/**
 * Motor de misiones: crear, editar, aceptar, entregar evidencia, evaluar y
 * recompensar. Las reglas puras viven en domain/questRules.ts; aquí se aplican
 * dentro de transacciones para que el estado nunca quede a medias.
 *
 * Garantías:
 * - Una misión solo da XP al APROBAR una evaluación basada en evidencia.
 * - La recompensa usa una clave única por misión (o por ciclo si es recurrente).
 * - Una misma evidencia no puede otorgar XP en dos misiones.
 * - Repetir casi la misma misión en pocos días rinde menos.
 */
import type { z } from 'zod';
import { db } from '@/db/db';
import { evidenceFingerprint } from '@/domain/evidence';
import { computeQuestXp, grantedQuestXp, PROGRESSION } from '@/domain/progression';
import { QuestDraftSchema, type QuestDraft } from '@/domain/questDraft';
import { REQUIREMENT_KIND_LABELS, STATUS_INFO } from '@/domain/questLabels';
import {
  acceptsEvidence,
  canDo,
  canResubmit,
  cycleKeyFor,
  evaluationFeedback,
  inCurrentCycle,
  isEditable,
  missingRequirements,
  questDesignProblems,
  questRewardKey,
  repetitionFactor,
  scoreEvaluation,
  type EvaluationInput,
  type QuestAction,
  type RepetitionCheck,
} from '@/domain/questRules';
import {
  EvaluationSchema,
  EvidenceSchema,
  QuestSchema,
  type Criterion,
  type Evaluation,
  type EvaluationMethod,
  type Evidence,
  type EvidenceKind,
  type EvidenceRequirement,
  type Origin,
  type Quest,
  type QuestCategory,
  type Question,
  type Rank,
  type Recurrence,
  type SkillId,
} from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addDays, isoToLocalDateKey, nowIso, toLocalDateKey } from '@/lib/dates';
import { UserFacingError } from '@/lib/errors';
import { uid } from '@/lib/ids';
import { truncate } from '@/lib/text';
import type { RewardEvent } from './events';
import { postMessage } from './messageService';
import { withRewards } from './rewardFlow';
import { findOrCreateSubSkill } from './subSkillService';
import { awardXp, isRewardGranted } from './xpService';

/* ------------------------------------------------------------------ */
/* Tipos de entrada                                                    */
/* ------------------------------------------------------------------ */

type WithOptionalId<T> = T extends unknown ? Omit<T, 'id'> & { id?: string } : never;

export type QuestionInput = WithOptionalId<Question>;

/** Contenido editable de una misión. La XP no se recibe: la calcula la fórmula. */
export interface QuestInput {
  title: string;
  description: string;
  objective: string;
  skillId: SkillId;
  subSkillId?: string;
  goalId?: string;
  category: QuestCategory;
  difficulty: Rank;
  estimatedMinutes: number;
  deadline?: string;
  evaluationMethod: EvaluationMethod;
  criteria: Array<WithOptionalId<Criterion>>;
  evidenceRequirements: Array<WithOptionalId<EvidenceRequirement>>;
  assessment?: { questions: QuestionInput[]; note?: string };
  passThreshold: number;
  recurrence: Recurrence;
}

export interface CreateQuestOptions {
  origin: Origin;
  /** Aceptarla al crearla (lo habitual en las misiones manuales). */
  accept?: boolean;
  /** Id fijo (misiones del tutorial). */
  id?: string;
  rankTrial?: Rank;
}

export interface QuestResult {
  quest: Quest;
  events: RewardEvent[];
}

export interface QuestEvidenceDraft {
  kind: EvidenceKind;
  text?: string;
  url?: string;
  imageDataUrl?: string;
  linkedLogId?: string;
  caption?: string;
}

export interface EvaluateInput extends EvaluationInput {
  /** Comentario libre del jugador sobre su entrega. */
  comment?: string;
}

export interface EvaluateResult {
  evaluation: Evaluation;
  quest: Quest;
  repetition: RepetitionCheck;
  events: RewardEvent[];
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined);

const QUEST_FIELD_LABELS: Record<string, string> = {
  title: 'Nombre',
  description: 'Descripción',
  objective: 'Objetivo',
  estimatedMinutes: 'Tiempo estimado',
  criteria: 'Criterios',
  evidenceRequirements: 'Evidencias',
  assessment: 'Preguntas',
  passThreshold: 'Nota mínima',
  deadline: 'Fecha límite',
};

/** Valida con Zod y convierte el primer problema en un mensaje legible. */
function parseOrThrow<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const parsed = schema.safeParse(data);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue ? QUEST_FIELD_LABELS[String(issue.path[0])] : undefined;
  throw new UserFacingError(`${field ? `${field}: ` : ''}${issue?.message ?? 'Datos inválidos.'}`);
}

/** Convierte la entrada en el contenido de la misión, conservando los ids existentes. */
function contentFrom(input: QuestInput) {
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    objective: input.objective.trim(),
    skillId: input.skillId,
    subSkillId: clean(input.subSkillId),
    goalId: clean(input.goalId),
    category: input.category,
    difficulty: input.difficulty,
    estimatedMinutes: Math.round(input.estimatedMinutes),
    deadline: clean(input.deadline),
    xpReward: computeQuestXp(input),
    evaluationMethod: input.evaluationMethod,
    criteria: input.criteria.map((c) => ({ id: c.id ?? uid(), text: c.text.trim(), weight: c.weight, required: c.required })),
    evidenceRequirements: input.evidenceRequirements.map((r) => ({
      id: r.id ?? uid(),
      kind: r.kind,
      description: r.description.trim(),
      minChars: r.kind === 'text' || r.kind === 'any' ? r.minChars || undefined : undefined,
    })),
    assessment: input.assessment?.questions.length
      ? { questions: input.assessment.questions.map((q) => ({ ...q, id: q.id ?? uid() })), note: clean(input.assessment.note) }
      : undefined,
    passThreshold: input.passThreshold,
    recurrence: input.recurrence,
  };
}

/** Valida el esquema y las reglas de diseño (la XP solo se gana con evidencia). */
function finalize(candidate: unknown): Quest {
  const quest = parseOrThrow(QuestSchema, candidate);
  const problems = questDesignProblems(quest);
  if (problems.length) throw new UserFacingError(problems.join(' '));
  return quest;
}

/** La subhabilidad debe pertenecer a la skill y el objetivo debe existir. */
async function checkLinks(input: Pick<QuestInput, 'skillId' | 'subSkillId' | 'goalId'>): Promise<void> {
  const subSkillId = clean(input.subSkillId);
  if (subSkillId) {
    const sub = await db.subSkills.get(subSkillId);
    if (!sub || sub.skillId !== input.skillId) throw new UserFacingError(`La subhabilidad elegida no pertenece a ${SKILLS[input.skillId].name}.`);
  }
  const goalId = clean(input.goalId);
  if (goalId && !(await db.goals.get(goalId))) throw new UserFacingError('El objetivo vinculado ya no existe.');
}

async function getQuest(id: string): Promise<Quest> {
  const quest = await db.quests.get(id);
  if (!quest) throw new UserFacingError('La misión ya no existe.');
  return quest;
}

/** Evidencias de la misión en su ciclo vigente. */
export async function currentEvidence(quest: Pick<Quest, 'id' | 'cycleKey'>): Promise<Evidence[]> {
  return (await db.evidence.where('questId').equals(quest.id).toArray()).filter((e) => inCurrentCycle(quest, e)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * ¿Alguna de estas huellas ya otorgó XP (o está pendiente de evaluación) en
 * otra misión u otro ciclo? Devuelve el título de esa misión.
 */
async function evidenceConflict(quest: Pick<Quest, 'id' | 'cycleKey'>, fingerprints: string[]): Promise<string | undefined> {
  if (!fingerprints.length) return undefined;
  const others = (await db.evidence.where('fingerprint').anyOf([...new Set(fingerprints)]).toArray()).filter(
    (e) => e.questId && !(e.questId === quest.id && inCurrentCycle(quest, e)),
  );
  for (const other of others) {
    const otherQuest = await db.quests.get(other.questId!);
    const rewarded = await isRewardGranted(questRewardKey({ id: other.questId!, cycleKey: other.cycleKey }));
    const pending = otherQuest?.status === 'submitted' && inCurrentCycle(otherQuest, other);
    if (rewarded || pending) return otherQuest?.title ?? 'una misión anterior';
  }
  return undefined;
}

/** Última evaluación no superada del ciclo vigente. */
async function lastFailedEvaluation(quest: Pick<Quest, 'id' | 'cycleKey'>): Promise<Evaluation | undefined> {
  const evaluations = await db.evaluations.where('questId').equals(quest.id).toArray();
  return evaluations
    .filter((e) => !e.passed && (e.cycleKey ?? undefined) === (quest.cycleKey ?? undefined))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
}

/** Comprueba que la misión se puede entregar. Lanza un error legible si no. */
async function assertSubmittable(quest: Quest, now: string): Promise<void> {
  const design = questDesignProblems(quest);
  if (design.length) throw new UserFacingError(design[0]);
  const evidence = await currentEvidence(quest);
  const missing = missingRequirements(quest, evidence);
  if (missing.length) throw new UserFacingError(`Falta evidencia: ${missing.map((r) => `«${r.description}»`).join(', ')}.`);
  const conflict = await evidenceConflict(
    quest,
    evidence.map((e) => e.fingerprint),
  );
  if (conflict) throw new UserFacingError(`Una de tus evidencias ya se usó en «${conflict}». Cada evidencia solo puede otorgar XP una vez.`);
  const check = canResubmit(quest, await lastFailedEvaluation(quest), evidence, new Date(now));
  if (!check.allowed) throw new UserFacingError(check.reason ?? 'Todavía no puedes volver a entregar esta misión.');
}

/** Estado de entrega para la interfaz (sin lanzar errores). */
export async function submissionStatus(questId: string): Promise<{ ready: boolean; reason?: string }> {
  try {
    const quest = await getQuest(questId);
    if (!canDo(quest, 'submit')) return { ready: false, reason: `La misión está ${STATUS_INFO[quest.status].label.toLowerCase()}.` };
    await assertSubmittable(quest, nowIso());
    return { ready: true };
  } catch (error) {
    return { ready: false, reason: error instanceof Error ? error.message : 'No se puede entregar todavía.' };
  }
}

/* ------------------------------------------------------------------ */
/* Crear y editar                                                      */
/* ------------------------------------------------------------------ */

/** Crea una misión manual o del sistema. Funciona sin IA. */
export async function createQuest(input: QuestInput, options: CreateQuestOptions): Promise<QuestResult> {
  const today = toLocalDateKey();
  if (clean(input.deadline) && input.deadline! < today) throw new UserFacingError('La fecha límite no puede estar en el pasado.');
  const accepted = !!options.accept;
  const create = async () => {
    const quest = await db.transaction('rw', [db.quests, db.subSkills, db.goals], async () => {
      await checkLinks(input);
      const now = nowIso();
      const quest = finalize({
        ...contentFrom(input),
        id: options.id ?? uid(),
        status: accepted ? 'accepted' : 'available',
        origin: options.origin,
        rankTrial: options.rankTrial,
        acceptedAt: accepted ? now : undefined,
        cycleKey: accepted ? cycleKeyFor(input.recurrence, today) : undefined,
        createdAt: now,
        updatedAt: now,
      });
      if (await db.quests.get(quest.id)) throw new UserFacingError('Ya existe una misión con ese identificador.');
      await db.quests.add(quest);
      return quest;
    });
    return { result: quest, events: [] as RewardEvent[] };
  };
  // Solo aceptar puede desbloquear logros (p. ej. «Architect of Fate»); crear una
  // misión disponible no cambia el progreso, así que no se revisan recompensas.
  const { result, events } = accepted ? await withRewards(create) : await create();
  return { quest: result, events };
}

export interface DraftOptions {
  origin: Origin;
  goalId?: string;
  accept?: boolean;
  /** Publica en el canal de THE SYSTEM el aviso [ QUEST GENERATED ]. */
  announce?: boolean;
}

/**
 * Convierte un borrador (de THE SYSTEM, una plantilla o una sugerencia) en
 * misión. El borrador se valida con su esquema antes de tocar la base de datos.
 */
export async function createQuestFromDraft(draft: QuestDraft, options: DraftOptions): Promise<QuestResult> {
  const valid = parseOrThrow(QuestDraftSchema, draft);
  // Se comprueba el diseño antes de crear nada (p. ej. la subhabilidad).
  const problems = questDesignProblems(valid);
  if (problems.length) throw new UserFacingError(problems.join(' '));
  const subSkill = valid.subSkillName ? await findOrCreateSubSkill({ skillId: valid.skillId, name: valid.subSkillName }, 'system') : undefined;
  const result = await createQuest(
    {
      title: valid.title,
      description: valid.description,
      objective: valid.objective,
      skillId: valid.skillId,
      subSkillId: subSkill?.id,
      goalId: options.goalId,
      category: valid.category,
      difficulty: valid.difficulty,
      estimatedMinutes: valid.estimatedMinutes,
      deadline: valid.deadlineDays ? addDays(toLocalDateKey(), valid.deadlineDays) : undefined,
      evaluationMethod: valid.evaluationMethod,
      criteria: valid.criteria,
      evidenceRequirements: valid.evidenceRequirements,
      assessment: valid.assessment,
      passThreshold: valid.passThreshold ?? PROGRESSION.defaultPassThreshold,
      recurrence: valid.recurrence ?? (valid.category === 'daily' ? 'daily' : valid.category === 'weekly' ? 'weekly' : 'none'),
    },
    { origin: options.origin, accept: options.accept },
  );
  if (options.announce) {
    await postMessage({
      role: 'system',
      kind: 'notification',
      banner: 'QUEST GENERATED',
      text:
        `Misión «${result.quest.title}» añadida a tu tablero (${SKILLS[result.quest.skillId].name} · dificultad ${result.quest.difficulty} · ${result.quest.xpReward} XP potencial). ` +
        (options.origin === 'system_ai' ? 'Propuesta por el proveedor de IA y validada por la app.' : 'Generada en modo local con reglas deterministas.'),
      source: options.origin === 'system_ai' ? 'ai' : 'local',
    });
  }
  return result;
}

/** Edita el contenido de una misión que aún no se entregó. La XP se recalcula con la fórmula. */
export async function updateQuest(id: string, input: QuestInput): Promise<Quest> {
  return db.transaction('rw', [db.quests, db.subSkills, db.goals, db.evidence], async () => {
    const current = await getQuest(id);
    if (!isEditable(current)) throw new UserFacingError('Solo puedes editar misiones disponibles, aceptadas o en curso.');
    if (clean(input.deadline) && input.deadline !== current.deadline && input.deadline! < toLocalDateKey()) {
      throw new UserFacingError('La fecha límite no puede estar en el pasado.');
    }
    await checkLinks(input);
    const now = nowIso();
    const recurrenceChanged = input.recurrence !== current.recurrence;
    const cycleKey = current.status !== 'available' && recurrenceChanged ? cycleKeyFor(input.recurrence, toLocalDateKey()) : current.cycleKey;
    const next = finalize({ ...current, ...contentFrom(input), cycleKey, updatedAt: now });

    // Las evidencias del ciclo vigente cuyos requisitos se quitaron dejan de existir;
    // las demás siguen al ciclo si la recurrencia cambió.
    const keptIds = new Set(next.evidenceRequirements.map((r) => r.id));
    const evidence = await currentEvidence(current);
    const orphans = evidence.filter((e) => !e.requirementId || !keptIds.has(e.requirementId));
    if (orphans.length) await db.evidence.bulkDelete(orphans.map((e) => e.id));
    if (cycleKey !== current.cycleKey) {
      const moved = evidence.filter((e) => !orphans.includes(e)).map((e) => ({ ...e, cycleKey }));
      if (moved.length) await db.evidence.bulkPut(moved);
    }
    await db.quests.put(next);
    return next;
  });
}

/* ------------------------------------------------------------------ */
/* Ciclo de vida                                                       */
/* ------------------------------------------------------------------ */

const ACTION_VERB: Record<QuestAction, string> = {
  accept: 'aceptar',
  start: 'empezar',
  pause: 'pausar',
  submit: 'entregar',
  withdraw: 'retirar la entrega de',
  reject: 'rechazar',
  reconsider: 'reconsiderar',
  archive: 'archivar',
  unarchive: 'restaurar',
};

/** Aplica una acción del ciclo de vida. Evaluar tiene su propia función. */
export async function transitionQuest(id: string, action: QuestAction, options: { reason?: string } = {}): Promise<QuestResult> {
  const { result, events } = await withRewards(async () => {
    const quest = await db.transaction('rw', [db.quests, db.evidence, db.evaluations, db.xpTransactions], async () => {
      const current = await getQuest(id);
      if (!canDo(current, action)) {
        throw new UserFacingError(`No se puede ${ACTION_VERB[action]} una misión con estado ${STATUS_INFO[current.status].label.toLowerCase()}.`);
      }
      const now = nowIso();
      let next: Quest;
      switch (action) {
        case 'accept':
          next = { ...current, status: 'accepted', acceptedAt: now, cycleKey: cycleKeyFor(current.recurrence, toLocalDateKey()), pausedAt: undefined };
          break;
        case 'start':
          next = { ...current, status: 'in_progress', startedAt: current.startedAt ?? now, pausedAt: undefined };
          break;
        case 'pause':
          next = { ...current, status: 'accepted', pausedAt: now };
          break;
        case 'submit':
          await assertSubmittable(current, now);
          next = { ...current, status: 'submitted', submittedAt: now, startedAt: current.startedAt ?? now, pausedAt: undefined };
          break;
        case 'withdraw':
          next = { ...current, status: 'in_progress', submittedAt: undefined };
          break;
        case 'reject':
          next = { ...current, status: 'rejected', rejectedAt: now, rejectionReason: clean(options.reason)?.slice(0, 300), pausedAt: undefined };
          break;
        case 'reconsider':
          next = {
            ...current,
            status: 'available',
            rejectedAt: undefined,
            rejectionReason: undefined,
            acceptedAt: undefined,
            startedAt: undefined,
            pausedAt: undefined,
            cycleKey: undefined,
          };
          break;
        case 'archive':
          next = { ...current, status: 'archived', archivedAt: now, archivedFrom: current.status };
          break;
        case 'unarchive':
          next = { ...current, status: current.archivedFrom ?? 'available', archivedAt: undefined, archivedFrom: undefined };
          break;
      }
      next = QuestSchema.parse({ ...next, updatedAt: now });
      await db.quests.put(next);
      return next;
    });
    return { result: quest, events: [] };
  });
  return { quest: result, events };
}

/* ------------------------------------------------------------------ */
/* Evidencias                                                          */
/* ------------------------------------------------------------------ */

/**
 * Añade evidencia a un requisito. Si la misión estaba aceptada, pasa a «en
 * curso». La evidencia de diario debe ser de la misma skill y posterior a la
 * aceptación (y del ciclo vigente en las recurrentes).
 */
export async function addQuestEvidence(questId: string, requirementId: string, draft: QuestEvidenceDraft): Promise<{ evidence: Evidence; quest: Quest }> {
  return db.transaction('rw', [db.quests, db.evidence, db.dailyLogs, db.xpTransactions], async () => {
    const quest = await getQuest(questId);
    if (!acceptsEvidence(quest)) {
      throw new UserFacingError(quest.status === 'available' ? 'Acepta la misión antes de añadir evidencias.' : 'La misión no admite evidencias en su estado actual.');
    }
    const req = quest.evidenceRequirements.find((r) => r.id === requirementId);
    if (!req) throw new UserFacingError('Ese requisito de evidencia ya no existe.');
    if (req.kind !== 'any' && req.kind !== draft.kind) throw new UserFacingError(`Este requisito pide: ${REQUIREMENT_KIND_LABELS[req.kind].toLowerCase()}.`);

    const text = draft.kind === 'text' ? draft.text?.trim() : undefined;
    if (draft.kind === 'text') {
      if (!text) throw new UserFacingError('Escribe el contenido de la evidencia.');
      const min = req.minChars ?? 0;
      if (text.length < min) throw new UserFacingError(`La evidencia debe tener al menos ${min} caracteres (ahora tiene ${text.length}).`);
    }
    if (draft.kind === 'log') {
      const log = draft.linkedLogId ? await db.dailyLogs.get(draft.linkedLogId) : undefined;
      if (!log) throw new UserFacingError('Ese registro del diario ya no existe.');
      if (log.skillId !== quest.skillId) throw new UserFacingError(`El registro debe ser de ${SKILLS[quest.skillId].name}.`);
      if (log.date < isoToLocalDateKey(quest.acceptedAt ?? quest.createdAt)) {
        throw new UserFacingError('El registro debe ser del día en que aceptaste la misión o posterior.');
      }
      if (quest.cycleKey && cycleKeyFor(quest.recurrence, log.date) !== quest.cycleKey) {
        throw new UserFacingError(quest.recurrence === 'daily' ? 'Esta misión es diaria: el registro debe ser de hoy.' : 'Esta misión es semanal: el registro debe ser de esta semana.');
      }
    }

    const content = {
      kind: draft.kind,
      text,
      url: draft.kind === 'link' ? draft.url?.trim() : undefined,
      imageDataUrl: draft.kind === 'image' ? draft.imageDataUrl : undefined,
      linkedLogId: draft.kind === 'log' ? draft.linkedLogId : undefined,
    };
    const fingerprint = evidenceFingerprint(content);
    const existing = await currentEvidence(quest);
    if (existing.length >= PROGRESSION.maxEvidencePerQuest) throw new UserFacingError(`Una misión admite hasta ${PROGRESSION.maxEvidencePerQuest} evidencias.`);
    if (existing.filter((e) => e.requirementId === requirementId).length >= PROGRESSION.maxEvidencePerRequirement) {
      throw new UserFacingError(`Cada requisito admite hasta ${PROGRESSION.maxEvidencePerRequirement} evidencias.`);
    }
    if (existing.some((e) => e.fingerprint === fingerprint)) throw new UserFacingError('Ya añadiste esta evidencia a la misión.');
    const conflict = await evidenceConflict(quest, [fingerprint]);
    if (conflict) throw new UserFacingError(`Esta evidencia ya se usó en «${conflict}». Cada evidencia solo puede otorgar XP una vez.`);

    const now = nowIso();
    const evidence = parseOrThrow(EvidenceSchema, {
      id: uid(),
      questId,
      cycleKey: quest.cycleKey,
      requirementId,
      ...content,
      caption: clean(draft.caption)?.slice(0, 200),
      fingerprint,
      createdAt: now,
    });
    await db.evidence.add(evidence);
    let next = quest;
    if (quest.status === 'accepted') {
      next = { ...quest, status: 'in_progress', startedAt: quest.startedAt ?? now, pausedAt: undefined, updatedAt: now };
      await db.quests.put(next);
    }
    return { evidence, quest: next };
  });
}

/** Quita una evidencia del ciclo vigente mientras la misión no esté entregada. */
export async function removeQuestEvidence(evidenceId: string): Promise<void> {
  await db.transaction('rw', [db.quests, db.evidence], async () => {
    const evidence = await db.evidence.get(evidenceId);
    if (!evidence?.questId) return;
    const quest = await db.quests.get(evidence.questId);
    if (quest && (!acceptsEvidence(quest) || !inCurrentCycle(quest, evidence))) {
      throw new UserFacingError('Solo puedes quitar evidencias de una misión aceptada o en curso.');
    }
    await db.evidence.delete(evidenceId);
  });
}

/* ------------------------------------------------------------------ */
/* Evaluación y recompensa                                             */
/* ------------------------------------------------------------------ */

/** Misiones completadas en la ventana reciente (para el rendimiento decreciente). */
async function recentlyCompleted(now: string): Promise<Quest[]> {
  const since = new Date(new Date(now).getTime() - PROGRESSION.questRepeatWindowDays * 86_400_000).toISOString();
  const passed = (await db.evaluations.where('createdAt').above(since).toArray()).filter((e) => e.passed);
  const quests = await db.quests.bulkGet([...new Set(passed.map((e) => e.questId))]);
  return quests.filter((q): q is Quest => !!q);
}

/**
 * Evalúa una misión entregada con la rúbrica (y las preguntas, si las hay).
 * Aprobada → completada y XP una sola vez. No aprobada → vuelve a «en curso».
 */
export async function evaluateQuest(questId: string, input: EvaluateInput): Promise<EvaluateResult> {
  const { result, events } = await withRewards(async () => {
    const out = await db.transaction('rw', [db.quests, db.evaluations, db.evidence, db.xpTransactions], async () => {
      const quest = await getQuest(questId);
      if (quest.status !== 'submitted') throw new UserFacingError('Solo se pueden evaluar misiones entregadas.');
      const now = nowIso();
      const levels = new Map(input.criteria.map((c) => [c.criterionId, c.level]));
      const notes = new Map(input.criteria.map((c) => [c.criterionId, clean(c.note)?.slice(0, 500)]));
      const score = scoreEvaluation(quest, input);
      const evidence = await currentEvidence(quest);
      const evaluationId = uid();

      let repetition: RepetitionCheck = { factor: 1, repeats: 0 };
      let xpGranted = 0;
      const rewardEvents: RewardEvent[] = [];
      let next: Quest;
      if (score.passed) {
        repetition = repetitionFactor(quest, await recentlyCompleted(now));
        const amount = Math.max(1, Math.round(grantedQuestXp(quest.xpReward, score.score) * repetition.factor));
        const award = await awardXp({
          dedupeKey: questRewardKey(quest),
          sourceType: 'quest',
          sourceId: quest.id,
          questId: quest.id,
          evaluationId,
          skillId: quest.skillId,
          subSkillId: quest.subSkillId,
          amount,
          reason: truncate(
            `Misión completada: «${quest.title}» · ${score.score}/100${repetition.repeats ? ` · repetición reciente (×${repetition.factor})` : ''}`,
            300,
          ),
        });
        rewardEvents.push({ type: 'quest_completed', questId: quest.id, questTitle: quest.title, score: score.score });
        if (award.awarded) {
          xpGranted = amount;
          rewardEvents.push({ type: 'xp', skillId: quest.skillId, amount, reason: `Misión: ${truncate(quest.title, 60)}` });
        }
        next = { ...quest, status: 'completed', completedAt: now, updatedAt: now };
      } else {
        next = { ...quest, status: 'in_progress', submittedAt: undefined, updatedAt: now };
      }

      const parts = [evaluationFeedback(quest, score, levels)];
      if (repetition.repeats) {
        parts.push(
          `Completaste una misión casi igual en los últimos ${PROGRESSION.questRepeatWindowDays} días: la XP se redujo al ${Math.round(repetition.factor * 100)} %. Varía el reto para seguir aprendiendo.`,
        );
      }
      const comment = clean(input.comment);
      if (comment) parts.push(`Tu comentario: ${comment}`);

      const evaluation = EvaluationSchema.parse({
        id: evaluationId,
        questId,
        cycleKey: quest.cycleKey,
        evaluator: quest.assessment ? 'auto' : 'self_rubric',
        criteriaResults: quest.criteria.map((c) => ({ criterionId: c.id, level: levels.get(c.id) ?? 'not_met', note: notes.get(c.id) })),
        answers: score.answers,
        rubricScore: score.rubricScore,
        examScore: score.examScore,
        score: score.score,
        passed: score.passed,
        feedback: truncate(parts.join('\n\n'), 2000),
        xpGranted,
        evidenceFingerprints: evidence.map((e) => e.fingerprint).slice(0, 40),
        createdAt: now,
      });
      await db.evaluations.add(evaluation);
      await db.quests.put(next);
      return { evaluation, quest: next, repetition, rewardEvents };
    });
    return { result: out, events: out.rewardEvents };
  });
  return { evaluation: result.evaluation, quest: result.quest, repetition: result.repetition, events };
}

/* ------------------------------------------------------------------ */
/* Recurrencia                                                         */
/* ------------------------------------------------------------------ */

const DAILY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const WEEKLY_KEY = /^\d{4}-W\d{2}$/;

/**
 * Abre el ciclo nuevo de las misiones diarias y semanales: las completadas
 * vuelven a «aceptada» y las pendientes empiezan el ciclo de cero. Nunca se
 * quita XP por no completar un ciclo.
 */
export async function renewRecurringQuests(today: string = toLocalDateKey()): Promise<number> {
  return db.transaction('rw', db.quests, async () => {
    const candidates = await db.quests.where('status').anyOf(['completed', 'accepted', 'in_progress']).toArray();
    const now = nowIso();
    const renewed: Quest[] = [];
    for (const q of candidates) {
      if (q.recurrence === 'none') continue;
      const cycle = cycleKeyFor(q.recurrence, today);
      if (!cycle) continue;
      const sameFormat = !!q.cycleKey && (q.recurrence === 'daily' ? DAILY_KEY : WEEKLY_KEY).test(q.cycleKey);
      if (sameFormat && q.cycleKey! >= cycle) continue;
      renewed.push({
        ...q,
        status: 'accepted',
        cycleKey: cycle,
        startedAt: undefined,
        submittedAt: undefined,
        completedAt: undefined,
        pausedAt: undefined,
        updatedAt: now,
      });
    }
    if (renewed.length) await db.quests.bulkPut(renewed);
    return renewed.length;
  });
}
