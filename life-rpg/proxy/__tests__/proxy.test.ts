import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderError, type GoalPlan, type SystemContext } from '@/system/contract';
import { RemoteProvider } from '@/system/remoteProvider';
import { sanitizePlan } from '@/system/validate';
import { FALLBACK_BETA, buildParams, createRunner, type CallLog, type ClaudeClient, type ClaudeConfig } from '../claude';
import { createHandler, type HandlerConfig, type ProxyRequest } from '../handler';
import { configFromEnv, createProxyServer } from '../server';

const CONFIG: ClaudeConfig = { model: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: true };
const HANDLER: HandlerConfig = { allowedOrigins: ['https://app.example'], maxBodyBytes: 256 * 1024, rateLimit: { max: 5, windowMs: 60_000 } };

const CONTEXT: SystemContext = {
  today: '2026-12-18',
  pace: 'standard',
  player: { name: 'Kai', level: 3, rank: 'E', totalXp: 420 },
  skills: (['intelligence', 'physical', 'finance', 'technology', 'social', 'emotional', 'culture', 'strategy'] as const).map((id) => ({
    id,
    level: 1,
    xp: 0,
    xp14: 0,
    logs14: 0,
    subSkills: [],
  })),
  goals: [],
  quests: [],
  recentLogs: [{ skillId: 'culture', date: '2026-12-17', activity: 'Leí 20 páginas en inglés', learning: 'Vocabulario de viajes' }],
};

const PLAN: GoalPlan = {
  goal: {
    title: 'Inglés nivel B2',
    description: 'Llegar a un B2 sólido en 6 meses.',
    skillIds: ['intelligence', 'culture'],
    subSkills: [{ skillId: 'intelligence', name: 'Inglés' }],
    targetDays: 180,
  },
  summary: 'Base diaria de exposición y práctica, con exámenes periódicos.',
  phases: [{ title: 'Diagnóstico', description: 'Saber desde dónde partes.' }],
  quests: [
    {
      title: 'Prueba de nivel inicial',
      description: 'Haz una prueba de nivel gratuita y guarda el resultado.',
      objective: 'Conocer tu nivel actual de inglés',
      skillId: 'intelligence',
      subSkillName: 'Inglés',
      category: 'main',
      difficulty: 'D',
      estimatedMinutes: 45,
      evaluationMethod: 'deliverable',
      criteria: [{ text: 'Resultado con nivel por destreza', weight: 2, required: true }],
      evidenceRequirements: [{ kind: 'text', description: 'Resultado y qué destreza es la más débil', minChars: 60 }],
      phase: 0,
    },
  ],
  assumptions: ['Puedes dedicar unos 30 minutos al día.'],
  notes: [],
};

function message(overrides: Partial<Anthropic.Beta.BetaMessage> & { text?: string } = {}): Anthropic.Beta.BetaMessage {
  const { text = JSON.stringify(PLAN), ...rest } = overrides;
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text, citations: null }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 800 },
    ...rest,
  } as unknown as Anthropic.Beta.BetaMessage;
}

function fakeClient(reply: () => Promise<Anthropic.Beta.BetaMessage>) {
  const stream = vi.fn((_body: unknown) => ({ finalMessage: reply }));
  const retrieve = vi.fn(async (id: string) => ({ id }));
  const client = { beta: { messages: { stream } }, models: { retrieve } } as unknown as ClaudeClient;
  return { client, stream, retrieve };
}

const post = (body: unknown, extra: Partial<ProxyRequest> = {}): ProxyRequest => ({
  method: 'POST',
  origin: 'https://app.example',
  remoteAddress: '203.0.113.7',
  body: JSON.stringify(body),
  ...extra,
});

const envelope = (task: string, input: unknown, context: unknown = CONTEXT) => ({ protocol: 'life-rpg.system/1', task, input, context });

describe('petición a Claude', () => {
  it('usa el modelo, effort, salida estructurada y fallbacks por defecto', () => {
    const params = buildParams('plan_goal', { text: 'Quiero mejorar mi inglés' }, CONTEXT, CONFIG) as unknown as Record<string, unknown>;
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.betas).toEqual([FALLBACK_BETA]);
    expect(params.fallbacks).toBe('default');
    expect(params).not.toHaveProperty('thinking');
    const output = params.output_config as { effort: string; format: { type: string; schema: { properties: Record<string, unknown> } } };
    expect(output.effort).toBe('medium');
    expect(output.format.type).toBe('json_schema');
    expect(Object.keys(output.format.schema.properties)).toEqual(expect.arrayContaining(['goal', 'quests', 'phases']));
    expect(output.format.schema.properties).not.toHaveProperty('meta');
    const content = (params.messages as Array<{ content: string }>)[0]!.content;
    expect(content).toContain('Quiero mejorar mi inglés');
    expect(content).toContain('"name":"Kai"');
  });

  it('sin fallbacks no envía la beta', () => {
    const params = buildParams('chat', { text: 'hola', history: [] }, CONTEXT, { ...CONFIG, fallbacks: false }) as unknown as Record<string, unknown>;
    expect(params).not.toHaveProperty('betas');
    expect(params).not.toHaveProperty('fallbacks');
  });

  it('el system prompt es fijo: no cambia con el jugador ni con la fecha', () => {
    const a = buildParams('plan_goal', { text: 'uno' }, CONTEXT, CONFIG) as unknown as { system: string };
    const b = buildParams('chat', { text: 'dos', history: [] }, { ...CONTEXT, today: '2027-01-01' }, CONFIG) as unknown as { system: string };
    expect(a.system).toBe(b.system);
    expect(a.system).toContain('B 2');
  });
});

describe('runner', () => {
  it('devuelve el resultado validado y registra solo metadatos', async () => {
    const { client } = fakeClient(async () => message());
    const logs: CallLog[] = [];
    const outcome = await createRunner(client, CONFIG, (e) => logs.push(e)).run('plan_goal', { text: 'inglés' }, CONTEXT);
    expect(outcome.ok).toBe(true);
    expect(logs).toEqual([expect.objectContaining({ task: 'plan_goal', ok: true, inputTokens: 1200, outputTokens: 800, fallback: false })]);
    expect(JSON.stringify(logs)).not.toContain('Kai');
  });

  it('un rechazo se devuelve como refused', async () => {
    const { client } = fakeClient(async () => message({ stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber', explanation: null } as never, text: '' }));
    const outcome = await createRunner(client, CONFIG).run('chat', { text: 'x', history: [] }, CONTEXT);
    expect(outcome).toEqual({ ok: false, status: 200, refused: true, error: 'el modelo rechazó la petición (cyber)' });
  });

  it('max_tokens, JSON inválido y esquema incumplido no pasan', async () => {
    const run = async (m: Anthropic.Beta.BetaMessage) => createRunner(fakeClient(async () => m).client, CONFIG).run('plan_goal', { text: 'inglés' }, CONTEXT);
    expect(await run(message({ stop_reason: 'max_tokens' }))).toMatchObject({ ok: false, status: 502, error: expect.stringContaining('max_tokens') });
    expect(await run(message({ text: 'no es json' }))).toMatchObject({ ok: false, error: 'el modelo no devolvió JSON válido' });
    expect(await run(message({ text: JSON.stringify({ ...PLAN, quests: [] }) }))).toMatchObject({ ok: false, error: expect.stringContaining('quests') });
  });

  it('un examen del modelo nunca es verificado', async () => {
    const exam = { verified: true, note: 'Examen sobre el tema' };
    const { client } = fakeClient(async () => message({ text: JSON.stringify(exam) }));
    const outcome = await createRunner(client, CONFIG).run('create_exam', { topic: 'Present perfect' }, CONTEXT);
    expect(outcome).toEqual({ ok: true, result: { verified: false, note: 'Examen sobre el tema' } });
  });

  it('traduce los errores tipados del SDK', async () => {
    const { client } = fakeClient(async () => {
      throw new Anthropic.APIConnectionError({ message: 'down' });
    });
    expect(await createRunner(client, CONFIG).run('chat', { text: 'x', history: [] }, CONTEXT)).toEqual({
      ok: false,
      status: 502,
      error: 'el proxy no pudo conectar con la API de Anthropic',
    });
    const noCreds = fakeClient(async () => message());
    (noCreds.client.models.retrieve as ReturnType<typeof vi.fn>).mockRejectedValue(new Anthropic.CredentialsError('no credentials'));
    expect(await createRunner(noCreds.client, CONFIG).ping()).toMatchObject({ ok: false, error: expect.stringContaining('ant auth login') });
  });

  it('ping comprueba el modelo sin generar tokens', async () => {
    const { client, stream, retrieve } = fakeClient(async () => message());
    expect(await createRunner(client, CONFIG).ping()).toEqual({ ok: true, result: { ok: true, provider: 'Anthropic · Claude', model: 'claude-opus-5-5' } });
    expect(retrieve).toHaveBeenCalledWith('claude-opus-5-5');
    expect(stream).not.toHaveBeenCalled();
  });
});

describe('manejador HTTP', () => {
  const setup = (now = () => 0) => {
    const fake = fakeClient(async () => message());
    return { ...fake, handle: createHandler(createRunner(fake.client, CONFIG), HANDLER, now) };
  };

  it('CORS: preflight para orígenes permitidos y 403 para el resto', async () => {
    const { handle, stream } = setup();
    const pre = await handle({ method: 'OPTIONS', origin: 'https://app.example', body: '' });
    expect(pre.status).toBe(204);
    expect(pre.headers['Access-Control-Allow-Origin']).toBe('https://app.example');
    expect(pre.headers['Access-Control-Allow-Methods']).toContain('POST');
    const evil = await handle(post(envelope('plan_goal', { text: 'inglés' }), { origin: 'https://evil.example' }));
    expect(evil.status).toBe(403);
    expect(evil.headers).not.toHaveProperty('Access-Control-Allow-Origin');
    expect(stream).not.toHaveBeenCalled();
  });

  it('sin origen solo desde la propia máquina', async () => {
    const { handle } = setup();
    expect((await handle(post(envelope('ping', {}, null), { origin: undefined }))).status).toBe(403);
    expect((await handle(post(envelope('ping', {}, null), { origin: undefined, remoteAddress: '127.0.0.1' }))).status).toBe(200);
  });

  it('valida protocolo, tarea, input y contexto antes de gastar tokens', async () => {
    const { handle, stream } = setup();
    const cases: Array<[unknown, string]> = [
      [{ ...envelope('plan_goal', { text: 'inglés' }), protocol: 'otro/1' }, 'protocolo'],
      [envelope('borrar_todo', {}), 'tarea desconocida'],
      [envelope('plan_goal', { text: 'x' }), 'input inválido'],
      [envelope('plan_goal', { text: 'inglés' }, null), 'contexto'],
    ];
    for (const [body, error] of cases) {
      const res = await handle(post(body));
      expect(res.status).toBe(400);
      expect(JSON.parse(res.body).error).toContain(error);
    }
    expect((await handle({ ...post({}), body: '{roto' })).status).toBe(400);
    expect((await handle({ ...post({}), body: null })).status).toBe(413);
    expect((await handle({ ...post({}), method: 'GET' })).status).toBe(405);
    expect(stream).not.toHaveBeenCalled();
  });

  it('limita las peticiones por dirección', async () => {
    let t = 0;
    const { handle } = setup(() => t);
    const req = post(envelope('ping', {}, null));
    for (let i = 0; i < 5; i += 1) expect((await handle(req)).status).toBe(200);
    expect((await handle(req)).status).toBe(429);
    t = 60_000;
    expect((await handle(req)).status).toBe(200);
  });

  it('todos los errores caben en el sobre del protocolo (máx. 500 caracteres)', async () => {
    const { handle } = setup();
    const res = await handle(post(envelope('plan_goal', { text: 'y'.repeat(5000) })));
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body).error.length).toBeLessThanOrEqual(500);
  });
});

describe('configuración', () => {
  it('valores por defecto seguros', () => {
    const config = configFromEnv({});
    expect(config.host).toBe('127.0.0.1');
    expect(config.claude).toEqual({ model: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: true });
  });

  it('rechaza el comodín y orígenes mal escritos', () => {
    expect(() => configFromEnv({ LIFE_RPG_ALLOWED_ORIGINS: '*' })).toThrow(/«\*»/);
    expect(() => configFromEnv({ LIFE_RPG_ALLOWED_ORIGINS: 'https://app.example/' })).toThrow(/sin ruta/);
    expect(() => configFromEnv({ LIFE_RPG_EFFORT: 'turbo' })).toThrow(/LIFE_RPG_EFFORT/);
    expect(configFromEnv({ LIFE_RPG_FALLBACKS: 'off' }).claude.fallbacks).toBe(false);
  });
});

describe('integración: RemoteProvider de la app ↔ servidor del proxy', () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

  async function start(reply: () => Promise<Anthropic.Beta.BetaMessage>) {
    const config = { ...configFromEnv({}), port: 0 };
    server = createProxyServer({ config, client: fakeClient(reply).client });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return new RemoteProvider(`http://127.0.0.1:${port}/`, 5000);
  }

  it('ping y plan llegan validados a la app y pasan sus reglas de diseño', async () => {
    const provider = await start(async () => message());
    expect(await provider.ping()).toEqual({ ok: true, provider: 'Anthropic · Claude', model: 'claude-opus-5-5' });
    const plan = await provider.planGoal({ text: 'Quiero mejorar mi inglés y alcanzar un nivel B2.' }, CONTEXT);
    const { plan: clean, rejected } = sanitizePlan(plan);
    expect(rejected).toBe(0);
    expect(clean?.quests[0]?.title).toBe('Prueba de nivel inicial');
  });

  it('un rechazo del modelo llega a la app como ProviderError «refused»', async () => {
    const provider = await start(async () => message({ stop_reason: 'refusal', text: '' }));
    const error = await provider.chat({ text: 'x', history: [] }, CONTEXT).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).reason).toBe('refused');
  });
});
