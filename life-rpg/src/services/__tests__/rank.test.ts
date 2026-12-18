import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { questDesignProblems } from '@/domain/questRules';
import { XPTransactionSchema, type SkillId } from '@/domain/schemas';
import { addDays, toLocalDateKey } from '@/lib/dates';
import { uid } from '@/lib/ids';
import { awakenPlayer } from '@/services/playerService';
import { loadProgressSnapshot } from '@/services/progressService';
import { addQuestEvidence, createQuest, evaluateQuest, transitionQuest } from '@/services/questService';
import { ensureRankTrial, loadRankStatus, trialQuestInput, type TrialRank } from '@/services/rankService';
import { checkPendingRewards } from '@/services/rewardFlow';

const today = toLocalDateKey();
const DAY = 86_400_000;
const REPORT =
  'Objetivo: escribir una guía breve de la historia de mi barrio para compartirla con mis vecinos. Día 1: busqué fuentes en la biblioteca y tomé notas. ' +
  'Día 2: entrevisté a dos vecinos mayores y ordené los hechos por épocas. Día 3: redacté la guía y la revisé con una amiga. Resultado: una guía de ' +
  'cuatro páginas. Aprendí a contrastar fuentes orales con documentos; el siguiente paso es añadir fotografías antiguas.';

/** Datos que cumplen los hitos del rango D: nivel 4, 4 skills en nivel 3, 5 misiones y 7 días activos. */
async function seedRankDMilestones() {
  const now = Date.now();
  const xp: Array<[SkillId, number]> = [
    ['intelligence', 300],
    ['physical', 300],
    ['finance', 300],
    ['culture', 400],
  ];
  await db.xpTransactions.bulkAdd(
    xp.map(([skillId, amount], i) =>
      XPTransactionSchema.parse({
        id: uid(),
        dedupeKey: `seed:${skillId}`,
        sourceType: 'quest',
        sourceId: `seed-quest-${i}`,
        skillId,
        amount,
        reason: 'Datos de prueba',
        createdAt: new Date(now - (12 - i) * DAY).toISOString(),
      }),
    ),
  );
  // Registros mínimos: solo se usan sus fechas y su skill para los contadores.
  await db.evaluations.bulkAdd(
    Array.from({ length: 5 }, (_, i) => ({ id: uid(), questId: `seed-quest-${i}`, passed: true, createdAt: new Date(now - (i + 2) * DAY).toISOString() }) as never),
  );
  await db.dailyLogs.bulkAdd(
    [9, 10].map((d) => ({ id: uid(), skillId: 'culture', date: addDays(today, -d), activity: 'Lectura', fields: {}, customFields: [] }) as never),
  );
}

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
  await awakenPlayer({ name: 'Kai', title: 'Aprendiz', avatar: { sigil: 'flame', hue: 220 }, soundEnabled: false });
});

describe('Pruebas de Rango', () => {
  it('todas las plantillas generan misiones BOSS válidas (evidencia mínima incluida)', async () => {
    for (const rank of ['D', 'C', 'B', 'A', 'S'] as TrialRank[]) {
      const input = trialQuestInput(rank, 'culture', today);
      expect(questDesignProblems({ ...input, criteria: input.criteria, evidenceRequirements: input.evidenceRequirements })).toEqual([]);
      const { quest } = await createQuest(input, { origin: 'system_local', rankTrial: rank, id: `t-${rank}` });
      expect(quest).toMatchObject({ category: 'boss', difficulty: rank, rankTrial: rank, status: 'available' });
      expect(quest.deadline! > today).toBe(true);
    }
  });

  it('sin hitos cumplidos no hay prueba: el rango no se gana solo con XP', async () => {
    const status = await loadRankStatus();
    expect(status).toMatchObject({ rank: 'E', target: 'D', ready: false });
    expect(status.checks.some((c) => !c.met)).toBe(true);
    expect(await ensureRankTrial()).toEqual([]);
    expect(await db.quests.where('rankTrial').equals('D').count()).toBe(0);
  });

  it('al cumplir los hitos genera UNA prueba centrada en la skill más fuerte, aunque se pida a la vez', async () => {
    await seedRankDMilestones();
    const status = await loadRankStatus();
    expect(status.ready).toBe(true);

    const results = await Promise.all([ensureRankTrial(), ensureRankTrial(), ensureRankTrial()]);
    const events = results.flat();
    expect(events).toEqual([{ type: 'rank_trial_available', rank: 'D', questId: 'rank-trial-d-1' }]);
    const trials = await db.quests.where('rankTrial').equals('D').toArray();
    expect(trials).toHaveLength(1);
    expect(trials[0]).toMatchObject({ skillId: 'culture', category: 'boss', difficulty: 'D', origin: 'system_local', status: 'available' });
    expect(trials[0]!.deadline).toBe(addDays(today, 7));
    expect((await loadProgressSnapshot()).rank).toBe('E');
    expect(await ensureRankTrial()).toEqual([]);
  });

  it('la revisión al arrancar la genera y lo anuncia en el canal de THE SYSTEM', async () => {
    await seedRankDMilestones();
    const events = await checkPendingRewards();
    expect(events).toContainEqual({ type: 'rank_trial_available', rank: 'D', questId: 'rank-trial-d-1' });
    const banners = (await db.systemMessages.toArray()).map((m) => m.banner);
    expect(banners).toContain('RANK TRIAL AVAILABLE');
    expect(await checkPendingRewards()).toEqual([]);
  });

  it('superar la prueba con evidencia y evaluación sube el rango (y solo entonces)', async () => {
    await seedRankDMilestones();
    await ensureRankTrial();
    const id = 'rank-trial-d-1';
    await transitionQuest(id, 'accept');
    const quest = (await db.quests.get(id))!;
    const [textReq, anyReq] = quest.evidenceRequirements;
    await addQuestEvidence(id, textReq!.id, { kind: 'text', text: REPORT });
    await addQuestEvidence(id, anyReq!.id, { kind: 'link', url: 'https://example.com/guia-del-barrio' });
    await transitionQuest(id, 'submit');
    expect((await loadProgressSnapshot()).rank).toBe('E');

    const result = await evaluateQuest(id, { criteria: quest.criteria.map((c) => ({ criterionId: c.id, level: 'met' as const })), answers: [] });
    expect(result.quest.status).toBe('completed');
    expect(result.events).toContainEqual({ type: 'rank_up', rank: 'D' });
    expect(result.events).toContainEqual({ type: 'achievement', achievementId: 'rank_d' });

    const status = await loadRankStatus();
    expect(status).toMatchObject({ rank: 'D', target: 'C', ready: false });
    expect(status.passed).toEqual([{ rank: 'D', questId: id, completedAt: result.quest.completedAt }]);
    const banners = (await db.systemMessages.toArray()).map((m) => m.banner);
    expect(banners).toContain('RANK UP');
  });

  it('una prueba rechazada sigue abierta; archivada no reaparece sola, pero el jugador puede pedir otro intento', async () => {
    await seedRankDMilestones();
    await ensureRankTrial();
    await transitionQuest('rank-trial-d-1', 'reject', { reason: 'Ahora no tengo tiempo' });
    expect(await ensureRankTrial()).toEqual([]);
    expect(await ensureRankTrial({ manual: true })).toEqual([]);
    await transitionQuest('rank-trial-d-1', 'archive');
    expect(await ensureRankTrial()).toEqual([]);
    expect(await db.quests.where('rankTrial').equals('D').count()).toBe(1);
    const events = await ensureRankTrial({ manual: true });
    expect(events).toEqual([{ type: 'rank_trial_available', rank: 'D', questId: 'rank-trial-d-2' }]);
    expect((await loadRankStatus()).trial?.id).toBe('rank-trial-d-2');
  });
});
