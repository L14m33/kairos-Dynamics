import { describe, expect, it, vi } from 'vitest';
import { ProviderError, type SystemContext } from '@/system/contract';
import { planFromText } from '@/system/local/planner';
import { PROTOCOL, RemoteProvider, checkEndpoint } from '@/system/remoteProvider';

const ctx: SystemContext = {
  today: '2026-12-18',
  player: { name: 'Kai', level: 3, rank: 'E', totalXp: 120 },
  pace: 'standard',
  skills: [],
  goals: [],
  quests: [],
  recentLogs: [],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function reason(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ProviderError) return e.reason;
    throw e;
  }
  return 'ok';
}

describe('RemoteProvider: solo habla con un proxy propio', () => {
  it('valida la URL del proxy y rechaza claves en ella', () => {
    expect(checkEndpoint('https://proxy.ejemplo.dev/system')).toMatchObject({ ok: true, host: 'proxy.ejemplo.dev' });
    expect(checkEndpoint('http://localhost:8787/system')).toMatchObject({ ok: true });
    expect(checkEndpoint('http://ejemplo.com/system')).toMatchObject({ ok: false });
    expect(checkEndpoint('https://user:pass@ejemplo.com')).toMatchObject({ ok: false });
    expect(checkEndpoint('https://ejemplo.com/v1?api_key=abc')).toMatchObject({ ok: false });
    expect(checkEndpoint('https://ejemplo.com/sk-ant-123')).toMatchObject({ ok: false });
    expect(() => new RemoteProvider('https://ejemplo.com/?token=1&key=2', 1000)).toThrow(ProviderError);
  });

  it('envía el protocolo sin credenciales y valida la respuesta', async () => {
    const plan = planFromText('Quiero leer más libros');
    const fetchImpl = vi.fn().mockResolvedValue(json({ result: plan }));
    const provider = new RemoteProvider('https://proxy.ejemplo.dev/system', 5000, fetchImpl);
    const result = await provider.planGoal({ text: 'Quiero leer más libros' }, ctx);
    // Un plan remoto nunca conserva parámetros de plantilla local.
    expect(result.meta).toBeUndefined();
    expect(result.quests).toHaveLength(plan.quests.length);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://proxy.ejemplo.dev/system');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(JSON.parse(init.body)).toMatchObject({ protocol: PROTOCOL, task: 'plan_goal', input: { text: 'Quiero leer más libros' } });
  });

  it('clasifica los fallos: red, tiempo, protocolo, esquema y rechazo', async () => {
    const make = (impl: (...args: unknown[]) => Promise<Response>, timeout = 5000) => new RemoteProvider('https://proxy.ejemplo.dev/system', timeout, impl);
    expect(await reason(make(() => Promise.reject(new TypeError('Failed to fetch'))).analyzeJournals(ctx))).toBe('network');
    expect(await reason(make(() => Promise.resolve(new Response('<html>', { status: 502 }))).analyzeJournals(ctx))).toBe('http');
    expect(await reason(make(() => Promise.resolve(json({ hola: 1 }))).analyzeJournals(ctx))).toBe('invalid_response');
    expect(await reason(make(() => Promise.resolve(json({ result: { analyzed: -1 } }))).analyzeJournals(ctx))).toBe('invalid_response');
    expect(await reason(make(() => Promise.resolve(json({ error: 'contenido no permitido', refused: true }, 200))).analyzeJournals(ctx))).toBe('refused');
    const slow = (_url: unknown, init: unknown) =>
      new Promise<Response>((_, reject) => (init as RequestInit).signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    expect(await reason(make(slow, 20).analyzeJournals(ctx))).toBe('timeout');
  });

  it('un modelo no puede marcar su examen como verificado', async () => {
    const draft = planFromText('Quiero aprender historia').quests.find((q) => q.category === 'exam')!;
    const { key: _k, phase: _p, ...examDraft } = draft;
    const provider = new RemoteProvider('https://proxy.ejemplo.dev/system', 5000, () => Promise.resolve(json({ result: { draft: examDraft, verified: true, note: 'Listo' } })));
    const proposal = await provider.createExam({ topic: 'historia' }, ctx);
    expect(proposal.verified).toBe(false);
  });
});
