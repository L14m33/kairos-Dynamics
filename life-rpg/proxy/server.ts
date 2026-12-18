/**
 * Proxy de referencia de THE SYSTEM para LIFE RPG.
 *
 *   npm run proxy:build && npm run proxy
 *
 * Guarda las credenciales de Anthropic en el servidor (nunca en la app) y
 * expone el protocolo `life-rpg.system/1`. Configuración por variables de
 * entorno: ver proxy/README.md.
 */
import { createServer, type Server } from 'node:http';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { createRunner, type CallLog, type ClaudeClient, type ClaudeConfig, type Effort } from './claude';
import { createHandler, isLoopback, type HandlerConfig } from './handler';

export interface ProxyConfig {
  host: string;
  port: number;
  claude: ClaudeConfig;
  handler: HandlerConfig;
}

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function intFrom(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} debe ser un entero entre ${min} y ${max}`);
  return n;
}

/** Lee y valida la configuración. Lanza un error legible si algo no cuadra. */
export function configFromEnv(env: Record<string, string | undefined>): ProxyConfig {
  const origins = (env.LIFE_RPG_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  for (const origin of origins) {
    if (origin === '*') throw new Error('LIFE_RPG_ALLOWED_ORIGINS no admite «*»: cualquiera podría gastar tu cuota. Escribe el origen exacto de tu app.');
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`origen no válido en LIFE_RPG_ALLOWED_ORIGINS: ${origin}`);
    }
    if (url.origin !== origin) throw new Error(`escribe el origen sin ruta ni barra final: ${url.origin} (no ${origin})`);
  }
  const effort = (env.LIFE_RPG_EFFORT ?? 'medium') as Effort;
  if (!EFFORTS.includes(effort)) throw new Error(`LIFE_RPG_EFFORT debe ser uno de: ${EFFORTS.join(', ')}`);
  const fallbacks = (env.LIFE_RPG_FALLBACKS ?? 'default').toLowerCase();
  if (fallbacks !== 'default' && fallbacks !== 'off') throw new Error('LIFE_RPG_FALLBACKS debe ser «default» u «off»');

  return {
    host: env.HOST?.trim() || '127.0.0.1',
    port: intFrom(env.PORT, 8787, 0, 65535, 'PORT'),
    claude: {
      model: env.LIFE_RPG_MODEL?.trim() || 'claude-opus-5-5',
      effort,
      maxTokens: intFrom(env.LIFE_RPG_MAX_TOKENS, 16000, 1024, 64000, 'LIFE_RPG_MAX_TOKENS'),
      fallbacks: fallbacks === 'default',
    },
    handler: {
      allowedOrigins: origins,
      maxBodyBytes: 256 * 1024,
      rateLimit: { max: intFrom(env.LIFE_RPG_RATE_LIMIT, 30, 1, 10_000, 'LIFE_RPG_RATE_LIMIT'), windowMs: 10 * 60 * 1000 },
    },
  };
}

export interface StartOptions {
  config: ProxyConfig;
  /** Cliente del SDK; por defecto uno nuevo que resuelve las credenciales del entorno. */
  client?: ClaudeClient;
  log?: (entry: CallLog) => void;
}

export function createProxyServer({ config, client, log }: StartOptions): Server {
  // Por debajo del máximo de espera que admite la app (120 s).
  const sdk = client ?? new Anthropic({ timeout: 115_000, maxRetries: 1 });
  const handle = createHandler(createRunner(sdk, config.claude, log), config.handler);

  return createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > config.handler.maxBodyBytes) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      handle({
        method: req.method ?? 'GET',
        origin,
        remoteAddress: req.socket.remoteAddress,
        body: tooLarge ? null : Buffer.concat(chunks).toString('utf8'),
      })
        .then((response) => {
          res.writeHead(response.status, response.headers);
          res.end(response.body);
        })
        .catch(() => {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'error interno del proxy' }));
        });
    });
  });
}

function logLine(entry: CallLog) {
  // Solo metadatos: nunca el contexto, la entrada ni la respuesta del jugador.
  console.info(JSON.stringify({ at: new Date().toISOString(), ...entry }));
}

async function main() {
  let config: ProxyConfig;
  try {
    config = configFromEnv(process.env);
  } catch (e) {
    console.error(`[life-rpg-proxy] Configuración no válida: ${(e as Error).message}`);
    process.exit(1);
  }
  const server = createProxyServer({ config, log: logLine });
  server.listen(config.port, config.host, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : config.port;
    const shown = config.host.includes(':') ? `[${config.host}]` : config.host;
    console.info(`[life-rpg-proxy] Escuchando en http://${shown}:${port}`);
    console.info(`[life-rpg-proxy] Modelo ${config.claude.model} · effort ${config.claude.effort} · fallbacks ${config.claude.fallbacks ? 'default' : 'off'}`);
    console.info(`[life-rpg-proxy] Orígenes permitidos: ${config.handler.allowedOrigins.join(', ') || '(ninguno)'}`);
    if (!isLoopback(config.host) && config.host !== 'localhost') {
      console.warn('[life-rpg-proxy] Aviso: escuchas fuera de localhost. Ponlo detrás de HTTPS y de un control de acceso; CORS no impide que otros programas lo llamen.');
    }
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
