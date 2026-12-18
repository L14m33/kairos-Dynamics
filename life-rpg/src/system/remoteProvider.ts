/**
 * Proveedor remoto: habla con un proxy PROPIO del jugador (p. ej. un pequeño
 * servidor que guarda la API key de un modelo de IA y nunca la expone).
 *
 * La app no guarda ni envía API keys: solo conoce la URL del proxy. Cada
 * respuesta se valida con el esquema de su tarea; si algo falla, el llamador
 * responde en modo local y lo indica.
 *
 * Protocolo (JSON por POST): { protocol, task, input, context } → { result } | { error }.
 * Ver docs/THE_SYSTEM.md.
 */
import { z } from 'zod';
import {
  ChatReplySchema,
  DraftBatchSchema,
  ExamProposalSchema,
  GoalPlanSchema,
  JournalAnalysisSchema,
  PlanRevisionSchema,
  ProviderError,
  ResourceListSchema,
  WeeklyInsightsSchema,
  type AIProvider,
  type ChatRequest,
  type ExamRequest,
  type ProviderInfo,
  type ResourceRequest,
  type SuggestRequest,
  type SystemContext,
  type WeeklyStats,
} from './contract';
import type { GoalPlan } from './contract';

export const PROTOCOL = 'life-rpg.system/1';

export type RemoteTask =
  | 'ping'
  | 'plan_goal'
  | 'revise_plan'
  | 'suggest_quests'
  | 'create_exam'
  | 'recommend_resources'
  | 'analyze_journals'
  | 'weekly_insights'
  | 'chat';

const EnvelopeSchema = z.union([
  z.object({ result: z.unknown() }),
  z.object({ error: z.string().max(500), refused: z.boolean().optional() }),
]);

export const PingResultSchema = z.object({
  ok: z.literal(true),
  provider: z.string().max(80).optional(),
  model: z.string().max(80).optional(),
});
export type PingResult = z.infer<typeof PingResultSchema>;

/* ------------------------------------------------------------------ */
/* Validación de la URL del proxy                                      */
/* ------------------------------------------------------------------ */

const SECRET_HINTS = /(api[_-]?key|apikey|access[_-]?token|secret|password|bearer|sk-[a-z0-9]|key=)/i;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export type EndpointCheck = { ok: true; url: string; host: string } | { ok: false; error: string };

/** Acepta https:// (o http:// solo en localhost) y rechaza URLs que parezcan contener credenciales. */
export function checkEndpoint(raw: string): EndpointCheck {
  const value = raw.trim();
  if (!value) return { ok: false, error: 'Escribe la URL de tu proxy.' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'No es una URL válida.' };
  }
  if (url.username || url.password) return { ok: false, error: 'La URL no puede incluir usuario ni contraseña.' };
  if (SECRET_HINTS.test(url.search) || SECRET_HINTS.test(url.pathname) || SECRET_HINTS.test(url.hash)) {
    return { ok: false, error: 'La URL parece contener una clave. Las API keys deben quedarse en tu servidor proxy, nunca en la app.' };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    return { ok: false, error: 'Usa https:// (http:// solo se admite en localhost).' };
  }
  url.hash = '';
  return { ok: true, url: url.toString(), host: url.host };
}

/* ------------------------------------------------------------------ */
/* Proveedor                                                           */
/* ------------------------------------------------------------------ */

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export class RemoteProvider implements AIProvider {
  readonly info: ProviderInfo;
  private readonly url: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(endpoint: string, timeoutMs: number, fetchImpl: FetchLike = (input, init) => fetch(input, init)) {
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    const check = checkEndpoint(endpoint);
    if (!check.ok) throw new ProviderError(check.error, 'not_configured');
    this.url = check.url;
    this.info = { kind: 'remote', label: `IA remota · ${check.host}`, ai: true };
  }

  /** Comprueba la conexión con el proxy. */
  ping(): Promise<PingResult> {
    return this.call('ping', {}, null, PingResultSchema);
  }

  planGoal(request: { text: string }, ctx: SystemContext): Promise<GoalPlan> {
    // El proveedor no decide la plantilla local: se descarta cualquier `meta`.
    return this.call('plan_goal', request, ctx, GoalPlanSchema).then(({ meta: _meta, ...plan }) => plan);
  }

  async revisePlan(request: { plan: GoalPlan; instruction: string }, ctx: SystemContext) {
    const revision = await this.call('revise_plan', request, ctx, PlanRevisionSchema);
    if (!revision.plan) return revision;
    const { meta: _meta, ...plan } = revision.plan;
    return { ...revision, plan };
  }

  suggestQuests(request: SuggestRequest, ctx: SystemContext) {
    return this.call('suggest_quests', request, ctx, DraftBatchSchema);
  }

  async createExam(request: ExamRequest, ctx: SystemContext) {
    const proposal = await this.call('create_exam', request, ctx, ExamProposalSchema);
    // Un modelo no puede declarar «verificadas» sus propias respuestas.
    return { ...proposal, verified: false };
  }

  recommendResources(request: ResourceRequest, ctx: SystemContext) {
    return this.call('recommend_resources', request, ctx, ResourceListSchema);
  }

  analyzeJournals(ctx: SystemContext) {
    return this.call('analyze_journals', {}, ctx, JournalAnalysisSchema);
  }

  weeklyInsights(stats: WeeklyStats, ctx: SystemContext) {
    return this.call('weekly_insights', { stats }, ctx, WeeklyInsightsSchema);
  }

  async chat(request: ChatRequest, ctx: SystemContext) {
    const reply = await this.call('chat', request, ctx, ChatReplySchema);
    if (reply.kind !== 'goal_proposal') return reply;
    const { meta: _meta, ...plan } = reply.plan;
    return { ...reply, plan };
  }

  private async call<T>(task: RemoteTask, input: unknown, context: SystemContext | null, schema: z.ZodType<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ protocol: PROTOCOL, task, input, context }),
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
    } catch (e) {
      if (controller.signal.aborted) throw new ProviderError(`el proveedor no respondió en ${Math.round(this.timeoutMs / 1000)} s`, 'timeout');
      // El texto del navegador («Failed to fetch», «Load failed»…) no ayuda: se explica qué revisar.
      throw new ProviderError('no se pudo conectar con el proxy (revisa la URL, que el servidor esté en marcha y que permita CORS para esta app)', 'network');
    } finally {
      clearTimeout(timer);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ProviderError(`el proxy respondió ${response.status} sin JSON válido`, response.ok ? 'invalid_response' : 'http');
    }
    const envelope = EnvelopeSchema.safeParse(body);
    if (!envelope.success) throw new ProviderError('la respuesta del proxy no sigue el protocolo', 'invalid_response');
    if ('error' in envelope.data) {
      throw new ProviderError(`el proveedor rechazó la petición: ${envelope.data.error}`, envelope.data.refused ? 'refused' : 'http');
    }
    if (!response.ok) throw new ProviderError(`el proxy respondió ${response.status}`, 'http');

    const parsed = schema.safeParse(envelope.data.result);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ProviderError(`la respuesta no cumple el esquema (${issue ? `${issue.path.join('.') || 'raíz'}: ${issue.message}` : 'inválida'})`, 'invalid_response');
    }
    return parsed.data;
  }
}
