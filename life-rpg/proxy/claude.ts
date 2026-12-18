/**
 * Llamada a Claude con el SDK oficial (@anthropic-ai/sdk).
 *
 * - Credenciales: las resuelve el SDK en el SERVIDOR (ANTHROPIC_API_KEY o el
 *   perfil de `ant auth login`). La app nunca las ve.
 * - Salida estructurada: el esquema Zod de cada tarea se convierte en el
 *   formato JSON de `output_config.format`, y la respuesta se vuelve a validar
 *   aquí con el mismo esquema (y otra vez en la app).
 * - Rechazos: se comprueba `stop_reason` antes de leer el contenido. Con
 *   `fallbacks: "default"` la API reintenta en el servidor con el modelo de
 *   respaldo recomendado; si toda la cadena rechaza, se devuelve `refused`.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { SystemContextSchema } from '@/system/contract';
import { SYSTEM_PROMPT } from './prompt';
import { TASKS, type ModelTask } from './tasks';

/** Contexto del jugador tal como lo valida el proxy. */
export type SystemContext = z.infer<typeof SystemContextSchema>;

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ClaudeConfig {
  model: string;
  effort: Effort;
  maxTokens: number;
  /** Respaldo en el servidor ante rechazos (`fallbacks: "default"`). */
  fallbacks: boolean;
}

export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

type StreamParams = Parameters<Anthropic['beta']['messages']['stream']>[0];

/** Lo que el proxy usa del cliente del SDK (así las pruebas pueden sustituirlo). */
export interface ClaudeClient {
  beta: { messages: { stream(body: StreamParams): { finalMessage(): Promise<Anthropic.Beta.BetaMessage> } } };
  models: { retrieve(modelId: string): Promise<{ id: string }> };
}

export type Outcome =
  | { ok: true; result: unknown }
  | { ok: false; status: number; error: string; refused?: boolean };

export interface CallLog {
  task: string;
  ok: boolean;
  status: number;
  ms: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  fallback?: boolean;
  error?: string;
}

export interface Runner {
  ping(): Promise<Outcome>;
  run(task: ModelTask, input: unknown, context: SystemContext): Promise<Outcome>;
}

/** El protocolo limita `error` a 500 caracteres. */
function clip(text: string, max = 300): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Traduce los errores tipados del SDK (nunca se compara el texto del mensaje). */
export function describeError(error: unknown): { status: number; error: string } {
  if (error instanceof Anthropic.CredentialsError || error instanceof Anthropic.AuthenticationError) {
    return { status: 502, error: 'el proxy no tiene credenciales válidas de Anthropic (ejecuta `ant auth login` o define ANTHROPIC_API_KEY en el servidor)' };
  }
  if (error instanceof Anthropic.PermissionDeniedError) return { status: 502, error: 'la cuenta de Anthropic del proxy no tiene acceso a este modelo' };
  if (error instanceof Anthropic.NotFoundError) return { status: 502, error: 'el modelo configurado en el proxy no existe o no está disponible' };
  if (error instanceof Anthropic.PaymentRequiredError) return { status: 502, error: 'la cuenta de Anthropic del proxy no tiene saldo o facturación activa' };
  if (error instanceof Anthropic.OverloadedError) return { status: 503, error: 'la API de Anthropic está saturada; prueba en unos minutos' };
  if (error instanceof Anthropic.RateLimitError) return { status: 429, error: 'se alcanzó el límite de uso de la API de Anthropic; prueba más tarde' };
  if (error instanceof Anthropic.BadRequestError) return { status: 502, error: `la API de Anthropic rechazó la petición: ${clip(error.message, 240)}` };
  if (error instanceof Anthropic.APIConnectionTimeoutError) return { status: 504, error: 'la API de Anthropic no respondió a tiempo' };
  if (error instanceof Anthropic.APIConnectionError) return { status: 502, error: 'el proxy no pudo conectar con la API de Anthropic' };
  if (error instanceof Anthropic.APIError) return { status: 502, error: `la API de Anthropic respondió ${error.status ?? 'con un error'}` };
  return { status: 500, error: 'error interno del proxy' };
}

function userMessage(task: ModelTask, input: unknown, context: SystemContext): string {
  return [
    `Tarea: ${task}`,
    `Fecha de hoy del jugador: ${context.today}`,
    '',
    TASKS[task].instruction,
    '',
    '<contexto_del_jugador>',
    JSON.stringify(context),
    '</contexto_del_jugador>',
    '',
    '<entrada>',
    JSON.stringify(input),
    '</entrada>',
  ].join('\n');
}

const formats = new Map<ModelTask, { type: 'json_schema'; schema: Record<string, unknown> }>();

/** Formato de salida de la tarea (se calcula una vez: el esquema es estable y la API cachea su compilación). */
export function outputFormat(task: ModelTask) {
  let format = formats.get(task);
  if (!format) {
    format = { type: 'json_schema', schema: zodOutputFormat(TASKS[task].output).schema };
    formats.set(task, format);
  }
  return format;
}

export function buildParams(task: ModelTask, input: unknown, context: SystemContext, config: ClaudeConfig): StreamParams {
  return {
    model: config.model,
    max_tokens: config.maxTokens,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage(task, input, context) }],
    output_config: { effort: config.effort, format: outputFormat(task) },
    ...(config.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
  };
}

export function createRunner(client: ClaudeClient, config: ClaudeConfig, log: (entry: CallLog) => void = () => {}): Runner {
  return {
    async ping() {
      const started = Date.now();
      try {
        // Comprueba credenciales y modelo sin generar tokens.
        const info = await client.models.retrieve(config.model);
        log({ task: 'ping', ok: true, status: 200, ms: Date.now() - started, model: info.id });
        return { ok: true, result: { ok: true, provider: 'Anthropic · Claude', model: clip(info.id, 80) } };
      } catch (e) {
        const failure = describeError(e);
        log({ task: 'ping', ok: false, ms: Date.now() - started, ...failure });
        return { ok: false, ...failure };
      }
    },

    async run(task, input, context) {
      const started = Date.now();
      const done = (outcome: Outcome, message?: Anthropic.Beta.BetaMessage): Outcome => {
        log({
          task,
          ok: outcome.ok,
          status: outcome.ok ? 200 : outcome.status,
          ms: Date.now() - started,
          model: message?.model,
          inputTokens: message?.usage.input_tokens,
          outputTokens: message?.usage.output_tokens,
          fallback: message ? message.content.some((block) => block.type === 'fallback') : undefined,
          error: outcome.ok ? undefined : outcome.error,
        });
        return outcome;
      };

      let message: Anthropic.Beta.BetaMessage;
      try {
        // En streaming para no chocar con tiempos de espera en respuestas largas.
        message = await client.beta.messages.stream(buildParams(task, input, context, config)).finalMessage();
      } catch (e) {
        return done({ ok: false, ...describeError(e) });
      }

      if (message.stop_reason === 'refusal') {
        const category = message.stop_details?.category;
        // El proxy funcionó y el modelo respondió: 200 con el sobre de error y `refused`.
        return done({ ok: false, status: 200, refused: true, error: `el modelo rechazó la petición${category ? ` (${category})` : ''}` }, message);
      }
      if (message.stop_reason === 'max_tokens') {
        return done({ ok: false, status: 502, error: 'la respuesta del modelo quedó incompleta (max_tokens); sube LIFE_RPG_MAX_TOKENS en el proxy' }, message);
      }

      const text = message.content
        .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return done({ ok: false, status: 502, error: 'el modelo no devolvió JSON válido' }, message);
      }
      const parsed = TASKS[task].output.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return done({ ok: false, status: 502, error: clip(`la respuesta del modelo no cumple el esquema (${issue ? `${issue.path.join('.') || 'raíz'}: ${issue.message}` : 'inválida'})`) }, message);
      }
      const result = task === 'create_exam' ? { ...(parsed.data as object), verified: false } : parsed.data;
      return done({ ok: true, result }, message);
    },
  };
}
