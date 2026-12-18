import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import type { SystemMessage } from '@/domain/schemas';
import { addDays, isoWeekKey, toLocalDateKey } from '@/lib/dates';
import { saveLog } from '@/services/logService';
import { awakenPlayer } from '@/services/playerService';
import { updateSettings } from '@/services/settingsService';
import {
  acceptGoalProposal,
  dismissProposal,
  generateWeeklyReport,
  maybeAutoWeeklyReport,
  runSystemAction,
  sendSystemMessage,
  testRemoteConnection,
} from '@/services/systemService';
import { GoalProposalPayloadSchema, readPayload, WeeklyReportPayloadSchema } from '@/system/payloads';

const today = toLocalDateKey();

async function messages(): Promise<SystemMessage[]> {
  return (await db.systemMessages.orderBy('createdAt').toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function lastSystemMessage(): Promise<SystemMessage> {
  const all = await messages();
  return all.filter((m) => m.role === 'system').at(-1)!;
}

async function lastProposal() {
  const all = (await messages()).filter((m) => m.kind === 'goal_proposal');
  const message = all.at(-1)!;
  return { message, payload: readPayload(message, GoalProposalPayloadSchema)! };
}

beforeEach(async () => {
  await clearAllTables();
  await awakenPlayer({ name: 'Kai', title: 'Aprendiz', avatar: { sigil: 'flame', hue: 220 }, soundEnabled: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('THE SYSTEM: del objetivo al tablero', () => {
  it('propone un plan local para «inglés B2», lo ajusta y lo acepta en una transacción', async () => {
    await sendSystemMessage('Quiero mejorar mi inglés y alcanzar un nivel B2.');
    const first = await lastProposal();
    expect(first.message.banner).toBe('NEW OBJECTIVE DETECTED');
    expect(first.message.source).toBe('local');
    expect(first.message.providerLabel).toBe('MODO LOCAL');
    expect(first.payload.status).toBe('pending');
    expect(first.payload.plan.goal.skillIds).toEqual(expect.arrayContaining(['intelligence', 'culture']));
    // Nada se crea hasta que el jugador acepta.
    expect(await db.goals.count()).toBe(0);

    await sendSystemMessage('Solo tengo 15 minutos al día');
    const revised = await lastProposal();
    expect(revised.message.banner).toBe('PLAN UPDATED');
    expect(revised.payload.revisionOf).toBe(first.message.id);
    expect(readPayload((await db.systemMessages.get(first.message.id))!, GoalProposalPayloadSchema)!.status).toBe('superseded');
    const daily = revised.payload.plan.quests.findIndex((q) => q.key === 'daily');
    expect(revised.payload.plan.quests[daily]!.estimatedMinutes).toBe(15);

    // El jugador quita la misión de escritura antes de aceptar.
    const include = revised.payload.plan.quests.map((_, i) => i).filter((i) => revised.payload.plan.quests[i]!.key !== 'writing');
    const result = await acceptGoalProposal(revised.message.id, include);
    expect(result.questIds).toHaveLength(include.length);

    const goal = (await db.goals.get(result.goalId))!;
    expect(goal.origin).toBe('system_local');
    expect(goal.plan?.phases.length).toBeGreaterThan(0);
    expect(goal.targetDate).toBe(addDays(today, revised.payload.plan.goal.targetDays!));
    const languages = await db.subSkills.where('skillId').equals('intelligence').filter((s) => s.name === 'Idiomas').toArray();
    expect(languages).toHaveLength(1);
    expect(goal.subSkillIds).toContain(languages[0]!.id);

    const quests = await db.quests.bulkGet(result.questIds);
    expect(quests.every((q) => q?.goalId === goal.id && q.origin === 'system_local')).toBe(true);
    // Fases 0 y 1 activas; el resto disponible. La XP la calcula la app.
    const byTitle = new Map(quests.map((q) => [q!.title, q!]));
    expect([...byTitle.values()].filter((q) => q.status === 'accepted').length).toBe(3);
    expect([...byTitle.values()].every((q) => q.xpReward > 0)).toBe(true);
    expect([...byTitle.keys()].some((t) => t.startsWith('Escribe 250'))).toBe(false);
    // Aceptar no da XP: solo la evidencia evaluada la da.
    expect(await db.xpTransactions.count()).toBe(0);

    const accepted = (await db.systemMessages.get(revised.message.id))!;
    expect(readPayload(accepted, GoalProposalPayloadSchema)).toMatchObject({ status: 'accepted', goalId: goal.id });
    expect((await lastSystemMessage()).banner).toBe('QUEST GENERATED');
  });

  it('no acepta dos veces la misma propuesta ni una descartada', async () => {
    await sendSystemMessage('Quiero leer más libros');
    const { message, payload } = await lastProposal();
    const all = payload.plan.quests.map((_, i) => i);
    await acceptGoalProposal(message.id, all);
    await expect(acceptGoalProposal(message.id, all)).rejects.toThrow(/ya no está pendiente/);
    expect(await db.goals.count()).toBe(1);

    await sendSystemMessage('Quiero dejar de procrastinar');
    const second = await lastProposal();
    await dismissProposal(second.message.id);
    await expect(acceptGoalProposal(second.message.id, [0])).rejects.toThrow(/ya no está pendiente/);
    await expect(acceptGoalProposal(second.message.id, [])).rejects.toThrow();
    expect(await db.goals.count()).toBe(1);
  });

  it('si una misión falla al crearse, no queda nada a medias', async () => {
    await sendSystemMessage('Quiero leer más libros');
    const { message } = await lastProposal();
    // Se corrompe una misión del plan guardado: la validación la descarta y no se puede elegir.
    const stored = (await db.systemMessages.get(message.id))!;
    const payload = readPayload(stored, GoalProposalPayloadSchema)!;
    payload.plan.quests[1]!.evidenceRequirements = [];
    await db.systemMessages.update(message.id, { payload });
    const result = await acceptGoalProposal(message.id, [0, 1, 2, 3, 4]);
    expect(result.questIds).toHaveLength(4);
    expect(await db.quests.where('goalId').equals(result.goalId).count()).toBe(4);
  });
});

describe('THE SYSTEM: respaldo local honesto', () => {
  it('con el modo remoto mal configurado responde en modo local y lo dice', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await updateSettings({ system: { mode: 'remote', endpoint: 'http://ejemplo.com/proxy', timeoutMs: 5000, autoWeeklyReport: true } });
    await sendSystemMessage('Quiero aprender a programar en Python');
    const { message } = await lastProposal();
    expect(message.source).toBe('local');
    expect(message.text).toMatch(/^\[ MODO LOCAL \] No se pudo usar el proveedor remoto: la configuración no es válida/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('si el proxy no responde, usa el modo local y explica el motivo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await updateSettings({ system: { mode: 'remote', endpoint: 'https://proxy.ejemplo.dev/system', timeoutMs: 5000, autoWeeklyReport: true } });
    await runSystemAction({ type: 'resources', skillId: 'technology' }, 'Recursos');
    const m = await lastSystemMessage();
    expect(m.kind).toBe('resources');
    expect(m.source).toBe('local');
    expect(m.text).toMatch(/no se pudo conectar con el proxy/);
  });

  it('una respuesta de IA válida se marca como IA y las misiones inválidas se descartan', async () => {
    const goodDraft = {
      title: 'Lee un artículo técnico',
      description: 'Elige un artículo sobre redes y resúmelo.',
      objective: 'Resumir un artículo técnico con tus palabras.',
      skillId: 'technology',
      category: 'side',
      difficulty: 'D',
      estimatedMinutes: 40,
      evaluationMethod: 'reading_reflection',
      criteria: [{ text: 'Resumí las ideas clave', weight: 2, required: true }],
      evidenceRequirements: [{ kind: 'text', description: 'Tu resumen', minChars: 200 }],
    };
    const noEvidence = { ...goodDraft, title: 'Sin evidencia', evidenceRequirements: [] };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: { drafts: [goodDraft, noEvidence], note: 'Dos retos de prueba.' } }), { status: 200 })),
    );
    await updateSettings({ system: { mode: 'remote', endpoint: 'https://proxy.ejemplo.dev/system', timeoutMs: 5000, autoWeeklyReport: true } });
    await runSystemAction({ type: 'challenge', skillId: 'technology' }, 'Desafío práctico');
    const m = await lastSystemMessage();
    expect(m.source).toBe('ai');
    expect(m.providerLabel).toBe('IA remota · proxy.ejemplo.dev');
    expect(m.text).toMatch(/Descarté una propuesta/);
    expect((m.payload as { drafts: unknown[] }).drafts).toHaveLength(1);
  });

  it('la prueba de conexión rechaza URLs con claves sin llamar a la red', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const r = await testRemoteConnection('https://proxy.ejemplo.dev/system?api_key=123', 5000);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/clave/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('THE SYSTEM: informes y análisis', () => {
  it('el informe semanal usa el libro de XP y no penaliza el descanso', async () => {
    await saveLog({
      skillId: 'intelligence',
      date: today,
      activity: 'Vocabulario de viajes',
      durationMin: 30,
      learning: 'Aprendí 20 palabras nuevas sobre aeropuertos y cómo pedir indicaciones.',
      reflection: 'Repasar en voz alta me ayudó a recordar mejor.',
      fields: {},
      customFields: [],
      evidence: [],
    });
    const message = await generateWeeklyReport();
    const payload = readPayload(message, WeeklyReportPayloadSchema)!;
    expect(payload.stats.week).toBe(isoWeekKey(today));
    expect(payload.stats.xpBySkill.intelligence).toBeGreaterThan(0);
    expect(payload.stats.logs).toBe(1);
    expect(payload.stats.neglected).not.toContain('intelligence');
    expect(payload.insights.highlights.join(' ')).toMatch(/XP/);
    expect(JSON.stringify(payload)).not.toMatch(/penaliz|perdiste/i);
  });

  it('el informe automático se genera una sola vez por semana', async () => {
    // El jugador «despertó» hace dos semanas.
    const twoWeeksAgo = new Date(Date.now() - 15 * 86_400_000).toISOString();
    await db.players.update('player', { createdAt: twoWeeksAgo });
    // Dos llamadas simultáneas (p. ej. al montar dos veces) comparten la misma ejecución.
    const [a, b] = await Promise.all([maybeAutoWeeklyReport(), maybeAutoWeeklyReport()]);
    expect([a, b]).toEqual([true, true]);
    expect(await maybeAutoWeeklyReport()).toBe(false);
    const reports = (await messages()).filter((m) => m.kind === 'weekly_report');
    expect(reports).toHaveLength(1);
    expect(reports[0]!.banner).toBe('WEEKLY REPORT AVAILABLE');
  });

  it('detecta skills descuidadas y entiende peticiones de examen sin inventar preguntas', async () => {
    await runSystemAction({ type: 'skill_gaps' }, 'Skills descuidadas');
    const gaps = await lastSystemMessage();
    expect(gaps.kind).toBe('skill_gaps');
    expect(gaps.banner).toBe('SKILL GAPS DETECTED');

    await sendSystemMessage('Hazme un examen de historia');
    const verified = await lastSystemMessage();
    expect(verified.banner).toBe('EXAM READY');
    expect((verified.payload as { verified: boolean }).verified).toBe(true);

    await sendSystemMessage('Hazme un examen de astrofísica cuántica');
    const refused = await lastSystemMessage();
    expect(refused.kind).toBe('text');
    expect(refused.text).toMatch(/no invento preguntas/);

    // Repaso pedido explícitamente: sin registros suficientes lo explica.
    await runSystemAction({ type: 'exam', topic: 'Repaso de FINANCE', skillId: 'finance', recall: true }, 'Repaso de FINANCE');
    const recall = await lastSystemMessage();
    expect(recall.text).toMatch(/al menos 2 registros/);
    expect(recall.text).not.toMatch(/banco verificado sobre/);
  });

  it('en modo local no finge conversar', async () => {
    await sendSystemMessage('¿Cuál es el sentido de la vida?');
    const m = await lastSystemMessage();
    expect(m.source).toBe('local');
    expect(m.text).toMatch(/no voy a fingir/);
  });
});
