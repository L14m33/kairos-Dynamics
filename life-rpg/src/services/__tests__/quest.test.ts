import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { computeQuestXp, grantedQuestXp } from '@/domain/progression';
import type { QuestDraft } from '@/domain/questDraft';
import { addDays, toLocalDateKey } from '@/lib/dates';
import { createGoal, goalProgress } from '@/services/goalService';
import { deleteLog, saveLog } from '@/services/logService';
import { awakenPlayer } from '@/services/playerService';
import {
  addQuestEvidence,
  createQuest,
  createQuestFromDraft,
  evaluateQuest,
  removeQuestEvidence,
  renewRecurringQuests,
  submissionStatus,
  transitionQuest,
  updateQuest,
  type QuestInput,
} from '@/services/questService';
import { seedTutorialQuests } from '@/services/tutorialQuests';

const today = toLocalDateKey();
const LONG_TEXT = 'Mi objetivo es leer dos libros de historia este mes porque quiero entender mejor el origen de mi ciudad y contarlo a mi familia.';

function manual(over: Partial<QuestInput> = {}): QuestInput {
  return {
    title: 'Resumen del capítulo 3',
    description: 'Leer el capítulo 3 del libro de historia y escribir un resumen propio.',
    objective: 'Escribir un resumen propio del capítulo 3.',
    skillId: 'culture',
    category: 'side',
    difficulty: 'D',
    estimatedMinutes: 45,
    evaluationMethod: 'reading_reflection',
    criteria: [
      { text: 'Resume las ideas principales', weight: 3, required: true },
      { text: 'Incluye una opinión personal', weight: 1, required: false },
    ],
    evidenceRequirements: [{ kind: 'text', description: 'Resumen escrito', minChars: 80 }],
    passThreshold: 70,
    recurrence: 'none',
    ...over,
  };
}

const draft: QuestDraft = {
  title: 'Vocabulario de viajes en inglés',
  description: 'Aprende 15 palabras de vocabulario de viajes y úsalas en frases propias.',
  objective: 'Usar 15 palabras nuevas en frases propias.',
  skillId: 'intelligence',
  subSkillName: 'Idiomas',
  category: 'side',
  difficulty: 'E',
  estimatedMinutes: 30,
  deadlineDays: 7,
  evaluationMethod: 'practical',
  criteria: [{ text: 'Usa las 15 palabras correctamente', weight: 2, required: true }],
  evidenceRequirements: [{ kind: 'any', description: 'Las frases escritas o una foto del cuaderno', minChars: 60 }],
};

/** Valora todos los criterios con el mismo nivel. */
function allCriteria(quest: { criteria: Array<{ id: string }> }, level: 'met' | 'partial' | 'not_met') {
  return quest.criteria.map((c) => ({ criterionId: c.id, level }));
}

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('crear y editar misiones (sin IA)', () => {
  it('crea una misión manual con ids, XP calculada por fórmula y aceptación opcional', async () => {
    const { quest } = await createQuest(manual(), { origin: 'manual', accept: true });
    expect(quest).toMatchObject({ status: 'accepted', origin: 'manual', recurrence: 'none' });
    expect(quest.xpReward).toBe(computeQuestXp({ difficulty: 'D', category: 'side', estimatedMinutes: 45 }));
    expect(quest.acceptedAt).toBeDefined();
    expect(quest.criteria.every((c) => c.id)).toBe(true);
    expect(quest.evidenceRequirements[0]!.id).toBeTruthy();
  });

  it('rechaza misiones que no se podrían evaluar con evidencia real', async () => {
    await expect(createQuest(manual({ evidenceRequirements: [] }), { origin: 'manual' })).rejects.toThrow(/evidencia/);
    await expect(createQuest(manual({ difficulty: 'B' }), { origin: 'manual' })).rejects.toThrow(/al menos 2/);
    await expect(createQuest(manual({ deadline: addDays(today, -1) }), { origin: 'manual' })).rejects.toThrow(/pasado/);
    await expect(createQuest(manual({ subSkillId: 'seed:physical:fuerza' }), { origin: 'manual' })).rejects.toThrow(/no pertenece/);
    await expect(createQuest(manual({ title: 'ab' }), { origin: 'manual' })).rejects.toThrow(/Nombre/);
    expect(await db.quests.count()).toBe(0);
  });

  it('crea desde un borrador validado, con subhabilidad, fecha límite y aviso de THE SYSTEM', async () => {
    const { quest } = await createQuestFromDraft(draft, { origin: 'system_local', announce: true });
    expect(quest).toMatchObject({ status: 'available', origin: 'system_local', passThreshold: 70, deadline: addDays(today, 7) });
    const sub = await db.subSkills.get(quest.subSkillId!);
    expect(sub).toMatchObject({ skillId: 'intelligence', name: 'Idiomas' });
    const [message] = await db.systemMessages.toArray();
    expect(message).toMatchObject({ banner: 'QUEST GENERATED', source: 'local' });
    // Un borrador inválido no llega a la base de datos (ni crea subhabilidades).
    const before = await db.subSkills.count();
    await expect(createQuestFromDraft({ ...draft, subSkillName: 'Nueva sub', evidenceRequirements: [] }, { origin: 'system_ai' })).rejects.toThrow();
    await expect(createQuestFromDraft({ ...draft, criteria: [] } as QuestDraft, { origin: 'system_ai' })).rejects.toThrow();
    expect(await db.subSkills.count()).toBe(before);
    expect(await db.quests.count()).toBe(1);
  });

  it('solo edita misiones abiertas, recalcula la XP y elimina evidencias de requisitos quitados', async () => {
    const { quest } = await createQuest(
      manual({ evidenceRequirements: [{ kind: 'text', description: 'Resumen escrito', minChars: 80 }, { kind: 'link', description: 'Fuente consultada' }] }),
      { origin: 'manual', accept: true },
    );
    await addQuestEvidence(quest.id, quest.evidenceRequirements[1]!.id, { kind: 'link', url: 'https://ejemplo.org/fuente' });
    const edited = await updateQuest(quest.id, {
      ...manual({ estimatedMinutes: 120, difficulty: 'C' }),
      criteria: quest.criteria,
      evidenceRequirements: [quest.evidenceRequirements[0]!],
    });
    expect(edited.xpReward).toBe(computeQuestXp({ difficulty: 'C', category: 'side', estimatedMinutes: 120 }));
    expect(edited.criteria.map((c) => c.id)).toEqual(quest.criteria.map((c) => c.id));
    expect(await db.evidence.count()).toBe(0);

    await addQuestEvidence(quest.id, edited.evidenceRequirements[0]!.id, { kind: 'text', text: LONG_TEXT });
    await transitionQuest(quest.id, 'submit');
    await expect(updateQuest(quest.id, manual())).rejects.toThrow(/Solo puedes editar/);
  });
});

describe('flujo completo: objetivo → misión → evidencia → evaluación → XP', () => {
  it('otorga XP una sola vez tras aprobar la evaluación y actualiza objetivo y logros', async () => {
    const goal = await createGoal({ title: 'Hablar inglés con fluidez', description: 'Llegar a B2', skillIds: ['intelligence', 'culture'] });
    const { quest } = await createQuestFromDraft(draft, { origin: 'system_local', goalId: goal.id });

    // No se puede añadir evidencia ni entregar antes de aceptar.
    await expect(addQuestEvidence(quest.id, quest.evidenceRequirements[0]!.id, { kind: 'text', text: LONG_TEXT })).rejects.toThrow(/Acepta/);
    const accepted = await transitionQuest(quest.id, 'accept');
    expect(accepted.quest.status).toBe('accepted');
    expect(accepted.events).toContainEqual({ type: 'achievement', achievementId: 'architect_of_fate' });

    const reqId = quest.evidenceRequirements[0]!.id;
    await expect(addQuestEvidence(quest.id, reqId, { kind: 'text', text: 'Muy corto' })).rejects.toThrow(/al menos 60/);
    expect((await submissionStatus(quest.id)).ready).toBe(false);
    await expect(transitionQuest(quest.id, 'submit')).rejects.toThrow(/Falta evidencia/);

    const added = await addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT });
    expect(added.quest.status).toBe('in_progress');
    await expect(addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT })).rejects.toThrow(/Ya añadiste/);
    expect(await submissionStatus(quest.id)).toEqual({ ready: true });

    // Sin entregar no hay evaluación posible: nunca XP por pulsar «completar».
    await expect(evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] })).rejects.toThrow(/entregadas/);
    expect(await db.xpTransactions.count()).toBe(0);

    await transitionQuest(quest.id, 'submit');
    const result = await evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [], comment: 'Usé las palabras en un diálogo.' });
    expect(result.quest.status).toBe('completed');
    expect(result.evaluation).toMatchObject({ passed: true, score: 100, evaluator: 'self_rubric', xpGranted: grantedQuestXp(quest.xpReward, 100) });
    expect(result.evaluation.feedback).toContain('Tu comentario');
    expect(result.events.map((e) => e.type)).toEqual(expect.arrayContaining(['quest_completed', 'xp', 'achievement']));
    expect(result.events).toContainEqual({ type: 'achievement', achievementId: 'first_quest' });

    const [tx] = await db.xpTransactions.toArray();
    expect(tx).toMatchObject({
      dedupeKey: `quest:${quest.id}`,
      sourceType: 'quest',
      questId: quest.id,
      evaluationId: result.evaluation.id,
      skillId: 'intelligence',
      subSkillId: quest.subSkillId,
      amount: quest.xpReward,
    });
    expect(tx!.reason).toContain(quest.title);

    // No se puede volver a evaluar ni a cobrar.
    await expect(evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] })).rejects.toThrow(/entregadas/);
    await expect(transitionQuest(quest.id, 'submit')).rejects.toThrow();
    expect(await db.xpTransactions.count()).toBe(1);

    const progress = goalProgress(await db.quests.where('goalId').equals(goal.id).toArray(), new Set());
    expect(progress).toMatchObject({ total: 1, completed: 1, ratio: 1 });
    const messages = await db.systemMessages.toArray();
    expect(messages.map((m) => m.banner)).toEqual(expect.arrayContaining(['QUEST COMPLETED', 'EXPERIENCE ACQUIRED']));
  });

  it('una evaluación no superada devuelve la misión a «en curso» sin XP y exige evidencia nueva', async () => {
    const { quest } = await createQuest(manual(), { origin: 'manual', accept: true });
    const reqId = quest.evidenceRequirements[0]!.id;
    const first = await addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT });
    await transitionQuest(quest.id, 'submit');
    const failed = await evaluateQuest(quest.id, { criteria: allCriteria(quest, 'partial'), answers: [] });
    expect(failed.quest.status).toBe('in_progress');
    expect(failed.evaluation).toMatchObject({ passed: false, xpGranted: 0 });
    expect(failed.evaluation.feedback).toContain('Obligatorio sin cumplir');
    expect(await db.xpTransactions.count()).toBe(0);

    // Reentregar lo mismo no vale, ni quitando y volviendo a añadir la misma evidencia.
    await expect(transitionQuest(quest.id, 'submit')).rejects.toThrow(/evidencia nueva/);
    await removeQuestEvidence(first.evidence.id);
    await addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT });
    await expect(transitionQuest(quest.id, 'submit')).rejects.toThrow(/evidencia nueva/);

    await addQuestEvidence(quest.id, reqId, { kind: 'text', text: `${LONG_TEXT} Añado una opinión: el capítulo explica bien las causas.` });
    await transitionQuest(quest.id, 'submit');
    const passed = await evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] });
    expect(passed.evaluation.passed).toBe(true);
    expect(await db.xpTransactions.count()).toBe(1);
    expect(await db.evaluations.count()).toBe(2);
  });

  it('una misma evidencia no otorga XP en dos misiones', async () => {
    const linkReq = [{ kind: 'link' as const, description: 'Enlace al trabajo' }];
    const a = (await createQuest(manual({ evidenceRequirements: linkReq }), { origin: 'manual', accept: true })).quest;
    const b = (await createQuest(manual({ title: 'Mapa conceptual del capítulo 4', evidenceRequirements: linkReq }), { origin: 'manual', accept: true })).quest;
    const url = 'https://docs.ejemplo.org/mi-resumen?utm_source=x';
    await addQuestEvidence(a.id, a.evidenceRequirements[0]!.id, { kind: 'link', url });
    // Mientras A no se entrega, B puede preparar la misma evidencia…
    await addQuestEvidence(b.id, b.evidenceRequirements[0]!.id, { kind: 'link', url: 'https://docs.ejemplo.org/mi-resumen' });
    await transitionQuest(a.id, 'submit');
    // …pero no entregarla mientras A está pendiente de evaluación o ya la cobró.
    await expect(transitionQuest(b.id, 'submit')).rejects.toThrow(/ya se usó/);
    await evaluateQuest(a.id, { criteria: allCriteria(a, 'met'), answers: [] });
    await expect(transitionQuest(b.id, 'submit')).rejects.toThrow(/ya se usó/);
    expect(await db.xpTransactions.count()).toBe(1);
  });

  it('acepta registros del diario como evidencia solo si son de la skill y posteriores a la aceptación', async () => {
    const quests = await seedTutorialQuests();
    expect(quests).toBe(3);
    expect(await seedTutorialQuests()).toBe(0);
    const tutorial = (await db.quests.get('tutorial-first-log'))!;
    await transitionQuest(tutorial.id, 'accept');

    const other = await saveLog({
      skillId: 'culture',
      date: today,
      activity: 'Museo de historia',
      learning: 'Aprendí cómo se fundó la ciudad y por qué se eligió ese valle.',
      fields: {},
      customFields: [],
      evidence: [],
    });
    const old = await saveLog({
      skillId: 'intelligence',
      date: addDays(today, -1),
      activity: 'Álgebra',
      learning: 'Repasé cómo despejar incógnitas en ecuaciones de primer grado.',
      fields: {},
      customFields: [],
      evidence: [],
    });
    const good = await saveLog({
      skillId: 'intelligence',
      date: today,
      activity: 'Fotosíntesis',
      learning: 'La clorofila absorbe luz para convertir CO2 y agua en glucosa y oxígeno.',
      reflection: 'Hacer un esquema me ayudó a recordar el proceso.',
      fields: {},
      customFields: [],
      evidence: [],
    });
    const reqId = tutorial.evidenceRequirements[0]!.id;
    await expect(addQuestEvidence(tutorial.id, reqId, { kind: 'text', text: LONG_TEXT })).rejects.toThrow(/registro del diario/);
    await expect(addQuestEvidence(tutorial.id, reqId, { kind: 'log', linkedLogId: other.log.id })).rejects.toThrow(/INTELLIGENCE/);
    await expect(addQuestEvidence(tutorial.id, reqId, { kind: 'log', linkedLogId: old.log.id })).rejects.toThrow(/aceptaste/);
    await addQuestEvidence(tutorial.id, reqId, { kind: 'log', linkedLogId: good.log.id });
    await expect(deleteLog(good.log.id)).rejects.toThrow(/evidencia/);

    await transitionQuest(tutorial.id, 'submit');
    const result = await evaluateQuest(tutorial.id, { criteria: allCriteria(tutorial, 'met'), answers: [] });
    expect(result.evaluation.passed).toBe(true);
    // XP de los registros del diario y de la misión, sin ninguna clave de recompensa repetida.
    const keys = (await db.xpTransactions.toArray()).map((t) => t.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('quest:tutorial-first-log');
  });
});

describe('exámenes', () => {
  it('corrige las preguntas automáticamente y, si no se aprueba, exige esperar para reintentar', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T09:00:00'));
    await seedTutorialQuests();
    const exam = (await db.quests.get('tutorial-first-exam'))!;
    await transitionQuest(exam.id, 'accept');
    // Sin requisitos de evidencia: se entrega directamente para presentar el examen.
    await transitionQuest(exam.id, 'submit');
    const wrong = await evaluateQuest(exam.id, {
      criteria: allCriteria(exam, 'met'),
      answers: [
        { questionId: 'tfe-q1', response: 0 },
        { questionId: 'tfe-q2', response: 2 },
        { questionId: 'tfe-q3', response: false },
        { questionId: 'tfe-q4', response: false },
        { questionId: 'tfe-q5', response: 'Por la distancia al Sol.', keyPointsCovered: [] },
      ],
    });
    // 2 de 7 puntos → examen 29; 0.7 × 29 + 0.3 × 100 = 50.
    expect(wrong.evaluation).toMatchObject({ evaluator: 'auto', examScore: 29, passed: false });
    expect(wrong.quest.status).toBe('in_progress');
    await expect(transitionQuest(exam.id, 'submit')).rejects.toThrow(/reintentar/);

    vi.setSystemTime(new Date('2026-12-17T21:30:00'));
    await transitionQuest(exam.id, 'submit');
    const right = await evaluateQuest(exam.id, {
      criteria: allCriteria(exam, 'met'),
      answers: [
        { questionId: 'tfe-q1', response: 1 },
        { questionId: 'tfe-q2', response: 2 },
        { questionId: 'tfe-q3', response: true },
        { questionId: 'tfe-q4', response: false },
        {
          questionId: 'tfe-q5',
          response: 'Porque el eje de la Tierra está inclinado y cambia el ángulo de la luz solar; no es por la distancia.',
          keyPointsCovered: [0, 1, 2],
        },
      ],
    });
    expect(right.evaluation).toMatchObject({ examScore: 100, score: 100, passed: true });
    expect(right.evaluation.answers.find((a) => a.questionId === 'tfe-q1')).toMatchObject({ correct: true });
  });
});

describe('ciclo de vida', () => {
  it('pausa, rechaza con motivo, reconsidera, archiva y restaura', async () => {
    const { quest } = await createQuest(manual(), { origin: 'manual' });
    expect(quest.status).toBe('available');
    await expect(transitionQuest(quest.id, 'pause')).rejects.toThrow(/No se puede pausar/);
    await transitionQuest(quest.id, 'accept');
    await transitionQuest(quest.id, 'start');
    const paused = await transitionQuest(quest.id, 'pause');
    expect(paused.quest).toMatchObject({ status: 'accepted' });
    expect(paused.quest.pausedAt).toBeDefined();
    const rejected = await transitionQuest(quest.id, 'reject', { reason: '  No es prioridad ahora  ' });
    expect(rejected.quest).toMatchObject({ status: 'rejected', rejectionReason: 'No es prioridad ahora' });
    const again = await transitionQuest(quest.id, 'reconsider');
    expect(again.quest).toMatchObject({ status: 'available' });
    expect(again.quest.rejectionReason).toBeUndefined();
    await transitionQuest(quest.id, 'accept');
    await transitionQuest(quest.id, 'start');
    const archived = await transitionQuest(quest.id, 'archive');
    expect(archived.quest).toMatchObject({ status: 'archived', archivedFrom: 'in_progress' });
    const restored = await transitionQuest(quest.id, 'unarchive');
    expect(restored.quest).toMatchObject({ status: 'in_progress' });
    expect(restored.quest.archivedFrom).toBeUndefined();
  });

  it('las misiones diarias dan XP una vez por ciclo y se renuevan sin quitar XP', async () => {
    const { quest } = await createQuest(
      manual({ title: 'Práctica diaria de lectura', category: 'daily', difficulty: 'E', estimatedMinutes: 20, recurrence: 'daily' }),
      { origin: 'manual', accept: true },
    );
    expect(quest.cycleKey).toBe(today);
    const reqId = quest.evidenceRequirements[0]!.id;
    await addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT });
    await transitionQuest(quest.id, 'submit');
    await evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] });

    expect(await renewRecurringQuests(today)).toBe(0);
    const tomorrow = addDays(today, 1);
    expect(await renewRecurringQuests(tomorrow)).toBe(1);
    const renewed = (await db.quests.get(quest.id))!;
    expect(renewed).toMatchObject({ status: 'accepted', cycleKey: tomorrow });
    expect(renewed.completedAt).toBeUndefined();

    // La evidencia de ayer no cuenta ni se puede reutilizar hoy.
    await expect(transitionQuest(quest.id, 'submit')).rejects.toThrow(/Falta evidencia/);
    await expect(addQuestEvidence(quest.id, reqId, { kind: 'text', text: LONG_TEXT })).rejects.toThrow(/ya se usó/);
    await addQuestEvidence(quest.id, reqId, { kind: 'text', text: `${LONG_TEXT} Hoy añadí el capítulo 2 y tomé notas de los personajes.` });
    await transitionQuest(quest.id, 'submit');
    await evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] });
    const keys = (await db.xpTransactions.toArray()).map((t) => t.dedupeKey).sort();
    expect(keys).toEqual([`quest:${quest.id}:${today}`, `quest:${quest.id}:${tomorrow}`].sort());
  });

  it('repetir casi la misma misión en pocos días rinde menos XP', async () => {
    let n = 0;
    const complete = async (title: string) => {
      const { quest } = await createQuest(manual({ title }), { origin: 'manual', accept: true });
      n += 1;
      // Cada entrega usa evidencia distinta (la misma evidencia no puede cobrarse dos veces).
      await addQuestEvidence(quest.id, quest.evidenceRequirements[0]!.id, { kind: 'text', text: `Entrega ${n} · ${title}: ${LONG_TEXT}` });
      await transitionQuest(quest.id, 'submit');
      return evaluateQuest(quest.id, { criteria: allCriteria(quest, 'met'), answers: [] });
    };
    const first = await complete('Resumen del capítulo de historia');
    const second = await complete('Resumen del capítulo de historia');
    expect(second.repetition).toEqual({ factor: 0.5, repeats: 1 });
    expect(second.evaluation.xpGranted).toBe(Math.round(first.evaluation.xpGranted * 0.5));
    expect(second.evaluation.feedback).toContain('se redujo al 50 %');
    const different = await complete('Crear una línea del tiempo del siglo XIX');
    expect(different.repetition.factor).toBe(1);
  });
});

describe('despertar', () => {
  it('deja las tres misiones de iniciación disponibles en el tablero', async () => {
    await awakenPlayer({ name: 'Kai', title: 'Aprendiz', avatar: { sigil: 'flame', hue: 220 }, soundEnabled: false });
    const quests = await db.quests.toArray();
    expect(quests.map((q) => q.id).sort()).toEqual(['tutorial-first-exam', 'tutorial-first-log', 'tutorial-first-step']);
    expect(quests.every((q) => q.status === 'available' && q.origin === 'system_local')).toBe(true);
  });
});
