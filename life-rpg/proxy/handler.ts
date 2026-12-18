/**
 * Manejador HTTP del protocolo `life-rpg.system/1`, independiente de node:http
 * para poder probarlo sin abrir puertos.
 *
 * Protecciones: CORS solo para los orígenes permitidos, peticiones sin origen
 * solo desde la propia máquina, límite de tamaño, límite de peticiones por
 * dirección y validación de todo lo que llega antes de gastar tokens.
 */
import { SystemContextSchema } from '@/system/contract';
import type { Runner } from './claude';
import { TASKS, isProxyTask } from './tasks';

export const PROTOCOL = 'life-rpg.system/1';

export interface HandlerConfig {
  /** Orígenes exactos (esquema + host + puerto) desde los que la app puede llamar. */
  allowedOrigins: readonly string[];
  maxBodyBytes: number;
  /** Peticiones permitidas por dirección en cada ventana. */
  rateLimit: { max: number; windowMs: number };
}

export interface ProxyRequest {
  method: string;
  origin?: string;
  remoteAddress?: string;
  /** null si el cuerpo superó el límite de tamaño mientras se leía. */
  body: string | null;
}

export interface ProxyResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopback(address: string | undefined): boolean {
  return address !== undefined && LOOPBACK.has(address);
}

export function createHandler(runner: Runner, config: HandlerConfig, now: () => number = Date.now) {
  const allowed = new Set(config.allowedOrigins);
  const windows = new Map<string, { start: number; count: number }>();

  function limited(key: string): boolean {
    const t = now();
    const current = windows.get(key);
    if (!current || t - current.start >= config.rateLimit.windowMs) {
      windows.set(key, { start: t, count: 1 });
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (t - w.start >= config.rateLimit.windowMs) windows.delete(k);
      }
      return false;
    }
    current.count += 1;
    return current.count > config.rateLimit.max;
  }

  return async function handle(request: ProxyRequest): Promise<ProxyResponse> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    };
    const reply = (status: number, payload: unknown): ProxyResponse => ({ status, headers, body: JSON.stringify(payload) });
    const fail = (status: number, error: string, refused?: boolean) => reply(status, refused ? { error, refused: true } : { error });

    // Origen: un navegador siempre lo envía en peticiones entre orígenes.
    if (request.origin !== undefined) {
      if (!allowed.has(request.origin)) return fail(403, 'origen no permitido: añádelo a LIFE_RPG_ALLOWED_ORIGINS en el proxy');
      headers['Access-Control-Allow-Origin'] = request.origin;
    } else if (!isLoopback(request.remoteAddress)) {
      // Sin origen (curl, scripts) solo desde la propia máquina.
      return fail(403, 'petición sin origen desde fuera de esta máquina');
    }

    if (request.method === 'OPTIONS') {
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept';
      headers['Access-Control-Max-Age'] = '600';
      return { status: 204, headers, body: '' };
    }
    if (request.method !== 'POST') {
      headers.Allow = 'POST, OPTIONS';
      return fail(405, 'usa POST');
    }
    if (request.body === null || Buffer.byteLength(request.body) > config.maxBodyBytes) return fail(413, 'la petición es demasiado grande');
    if (limited(request.remoteAddress ?? 'desconocida')) return fail(429, 'demasiadas peticiones; espera unos minutos');

    let payload: unknown;
    try {
      payload = JSON.parse(request.body);
    } catch {
      return fail(400, 'el cuerpo no es JSON válido');
    }
    if (typeof payload !== 'object' || payload === null) return fail(400, 'el cuerpo debe ser un objeto JSON');
    const { protocol, task, input, context } = payload as Record<string, unknown>;
    if (protocol !== PROTOCOL) return fail(400, `protocolo no soportado (se espera ${PROTOCOL})`);
    if (!isProxyTask(task)) return fail(400, 'tarea desconocida');

    if (task === 'ping') {
      const outcome = await runner.ping();
      return outcome.ok ? reply(200, { result: outcome.result }) : fail(outcome.status, outcome.error);
    }

    const parsedInput = TASKS[task].input.safeParse(input ?? {});
    if (!parsedInput.success) {
      const issue = parsedInput.error.issues[0];
      return fail(400, `input inválido para ${task}${issue ? ` (${issue.path.join('.') || 'raíz'}: ${issue.message})` : ''}`.slice(0, 300));
    }
    const parsedContext = SystemContextSchema.safeParse(context);
    if (!parsedContext.success) return fail(400, 'falta el contexto del jugador o no es válido');

    const outcome = await runner.run(task, parsedInput.data, parsedContext.data);
    return outcome.ok ? reply(200, { result: outcome.result }) : fail(outcome.status, outcome.error, outcome.refused);
  };
}
