/**
 * Reglas del motor de misiones (puras y deterministas).
 *
 * Ciclo de vida:
 *   available → accepted → in_progress → submitted → (evaluación) → completed
 *                                   ↑            │ no superada
 *                                   └────────────┘
 * Una misión solo se completa al aprobar una evaluación basada en evidencia:
 * nunca hay XP por pulsar un botón.
 */
import { isoWeekKey } from '@/lib/dates';
import { similarity } from '@/lib/text';
import { PROGRESSION } from './progression';
import type {
  Answer,
  Criterion,
  CriterionLevel,
  Evaluation,
  Evidence,
  EvidenceRequirement,
  Question,
  Quest,
  QuestStatus,
  Rank,
  Recurrence,
} from './schemas';

export type QuestAction = 'accept' | 'start' | 'pause' | 'submit' | 'withdraw' | 'reject' | 'reconsider' | 'archive' | 'unarchive';

/** Desde qué estados se permite cada acción. La evaluación tiene su propia regla (solo desde «submitted»). */
export const ACTION_FROM: Record<QuestAction, readonly QuestStatus[]> = {
  accept: ['available'],
  start: ['accepted'],
  pause: ['in_progress'],
  submit: ['accepted', 'in_progress'],
  withdraw: ['submitted'],
  reject: ['available', 'accepted', 'in_progress'],
  reconsider: ['rejected'],
  archive: ['available', 'accepted', 'in_progress', 'completed', 'rejected'],
  unarchive: ['archived'],
};

export function canDo(quest: Pick<Quest, 'status'>, action: QuestAction): boolean {
  return ACTION_FROM[action].includes(quest.status);
}

/** Estados en los que el jugador está trabajando la misión. */
export const ACTIVE_STATUSES: readonly QuestStatus[] = ['accepted', 'in_progress', 'submitted'];

/** Se puede editar el contenido de la misión mientras no esté entregada ni cerrada. */
export function isEditable(quest: Pick<Quest, 'status'>): boolean {
  return quest.status === 'available' || quest.status === 'accepted' || quest.status === 'in_progress';
}

/** Se pueden añadir o quitar evidencias mientras la misión está aceptada o en curso. */
export function acceptsEvidence(quest: Pick<Quest, 'status'>): boolean {
  return quest.status === 'accepted' || quest.status === 'in_progress';
}

/* ------------------------------------------------------------------ */
/* Recurrencia                                                         */
/* ------------------------------------------------------------------ */

/** Ciclo de una misión recurrente: el día (AAAA-MM-DD) o la semana ISO (AAAA-Www). */
export function cycleKeyFor(recurrence: Recurrence, date: string): string | undefined {
  if (recurrence === 'daily') return date;
  if (recurrence === 'weekly') return isoWeekKey(date);
  return undefined;
}

/** Clave única de la recompensa de una misión (una por ciclo en las recurrentes). */
export function questRewardKey(quest: Pick<Quest, 'id' | 'cycleKey'>): string {
  return quest.cycleKey ? `quest:${quest.id}:${quest.cycleKey}` : `quest:${quest.id}`;
}

/** Recurrencia por defecto según la categoría. */
export function defaultRecurrence(category: Quest['category']): Recurrence {
  if (category === 'daily') return 'daily';
  if (category === 'weekly') return 'weekly';
  return 'none';
}

/* ------------------------------------------------------------------ */
/* Evidencias                                                          */
/* ------------------------------------------------------------------ */

export interface RequirementState {
  requirement: EvidenceRequirement;
  evidence: Evidence[];
  satisfied: boolean;
}

/** ¿Esta evidencia cumple el requisito? */
export function evidenceMeets(req: EvidenceRequirement, e: Evidence): boolean {
  if (req.kind !== 'any' && req.kind !== e.kind) return false;
  switch (e.kind) {
    case 'text':
      return (e.text ?? '').trim().length >= Math.max(1, req.minChars ?? 1);
    case 'link':
      return !!e.url;
    case 'image':
      return !!e.imageDataUrl;
    case 'log':
      return !!e.linkedLogId;
  }
}

/** Estado de cada requisito con la evidencia del ciclo vigente. */
export function requirementStates(quest: Pick<Quest, 'evidenceRequirements'>, evidence: Evidence[]): RequirementState[] {
  return quest.evidenceRequirements.map((requirement) => {
    const items = evidence.filter((e) => e.requirementId === requirement.id);
    return { requirement, evidence: items, satisfied: items.some((e) => evidenceMeets(requirement, e)) };
  });
}

/** ¿La evidencia corresponde al ciclo vigente de la misión? (las no recurrentes no tienen ciclo). */
export function inCurrentCycle(quest: Pick<Quest, 'cycleKey'>, e: Pick<Evidence, 'cycleKey'>): boolean {
  return (e.cycleKey ?? undefined) === (quest.cycleKey ?? undefined);
}

/** ¿Todos los requisitos de evidencia están cubiertos? */
export function missingRequirements(quest: Pick<Quest, 'evidenceRequirements'>, evidence: Evidence[]): EvidenceRequirement[] {
  return requirementStates(quest, evidence)
    .filter((s) => !s.satisfied)
    .map((s) => s.requirement);
}

/** Evidencias mínimas que exige la dificultad; el examen cuenta como una. */
export function evidenceStrength(quest: { evidenceRequirements: readonly unknown[]; assessment?: unknown }): number {
  return quest.evidenceRequirements.length + (quest.assessment ? 1 : 0);
}

/** Problemas de diseño de una misión que impedirían evaluarla con evidencia real. */
export function questDesignProblems(quest: { evidenceRequirements: readonly unknown[]; assessment?: unknown; difficulty: Rank; criteria: readonly unknown[] }): string[] {
  const problems: string[] = [];
  const needed = PROGRESSION.minEvidenceByDifficulty[quest.difficulty];
  const have = evidenceStrength(quest);
  if (have === 0) {
    problems.push('Añade al menos un requisito de evidencia o preguntas de evaluación: la XP solo se gana demostrando el trabajo.');
  } else if (have < needed) {
    problems.push(`Una misión de dificultad ${quest.difficulty} necesita al menos ${needed} evidencias (las preguntas de evaluación cuentan como una).`);
  }
  if (quest.criteria.length === 0) problems.push('Añade al menos un criterio de evaluación.');
  return problems;
}

/* ------------------------------------------------------------------ */
/* Repetición                                                          */
/* ------------------------------------------------------------------ */

export interface RepetitionCheck {
  /** Multiplicador de la XP (1, 0.5 o 0.25). */
  factor: number;
  /** Misiones casi iguales completadas en la ventana reciente. */
  repeats: number;
}

/**
 * Rendimiento decreciente al repetir casi la misma misión sin aprender algo
 * nuevo: mismo skill y título muy similar, completada en los últimos días.
 * Los ciclos anteriores de la propia misión recurrente no cuentan: ya están
 * limitados a una recompensa por ciclo.
 */
export function repetitionFactor(
  quest: Pick<Quest, 'id' | 'title' | 'skillId'>,
  recentlyCompleted: Array<Pick<Quest, 'id' | 'title' | 'skillId'>>,
): RepetitionCheck {
  const repeats = new Set(
    recentlyCompleted
      .filter((q) => q.id !== quest.id && q.skillId === quest.skillId && similarity(q.title, quest.title) >= PROGRESSION.questRepeatSimilarity)
      .map((q) => q.id),
  ).size;
  const factors = PROGRESSION.questRepeatFactors;
  return { factor: factors[Math.min(repeats, factors.length - 1)]!, repeats };
}

/* ------------------------------------------------------------------ */
/* Evaluación                                                          */
/* ------------------------------------------------------------------ */

export const LEVEL_VALUE: Record<CriterionLevel, number> = { met: 1, partial: 0.5, not_met: 0 };

export interface AnswerInput {
  questionId: string;
  response: number | boolean | string;
  /** Preguntas abiertas: índices de los puntos clave que el jugador reconoce haber cubierto. */
  keyPointsCovered?: number[];
}

export interface EvaluationInput {
  criteria: Array<{ criterionId: string; level: CriterionLevel; note?: string }>;
  answers: AnswerInput[];
}

export interface EvaluationScore {
  rubricScore: number;
  examScore?: number;
  score: number;
  passed: boolean;
  answers: Answer[];
  /** Criterios obligatorios que no se cumplieron por completo. */
  failedRequired: Criterion[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function gradeAnswer(q: Question, a: AnswerInput | undefined): Answer {
  const max = q.points;
  switch (q.type) {
    case 'multiple_choice': {
      const response = typeof a?.response === 'number' ? a.response : -1;
      const correct = response === q.correctIndex;
      return { questionId: q.id, response, earned: correct ? max : 0, max, correct };
    }
    case 'true_false': {
      const answered = typeof a?.response === 'boolean';
      const correct = answered && a!.response === q.correct;
      return { questionId: q.id, response: answered ? (a!.response as boolean) : '', earned: correct ? max : 0, max, correct };
    }
    case 'open': {
      const text = typeof a?.response === 'string' ? a.response.trim().slice(0, 5000) : '';
      const covered =
        text.length >= PROGRESSION.openAnswerMinChars
          ? [...new Set(a?.keyPointsCovered ?? [])].filter((i) => Number.isInteger(i) && i >= 0 && i < q.keyPoints.length).sort((x, y) => x - y)
          : [];
      return { questionId: q.id, response: text, earned: round1((max * covered.length) / q.keyPoints.length), max, keyPointsCovered: covered };
    }
  }
}

/** Calcula la nota: rúbrica ponderada y, si hay preguntas, examen (70 %) + rúbrica (30 %). */
export function scoreEvaluation(quest: Pick<Quest, 'criteria' | 'assessment' | 'passThreshold'>, input: EvaluationInput): EvaluationScore {
  const levels = new Map(input.criteria.map((c) => [c.criterionId, c.level]));
  const totalWeight = quest.criteria.reduce((s, c) => s + c.weight, 0) || 1;
  const rubric = (quest.criteria.reduce((s, c) => s + c.weight * LEVEL_VALUE[levels.get(c.id) ?? 'not_met'], 0) / totalWeight) * 100;
  const failedRequired = quest.criteria.filter((c) => c.required && levels.get(c.id) !== 'met');

  let examScore: number | undefined;
  let answers: Answer[] = [];
  if (quest.assessment) {
    const byId = new Map(input.answers.map((a) => [a.questionId, a]));
    answers = quest.assessment.questions.map((q) => gradeAnswer(q, byId.get(q.id)));
    const max = answers.reduce((s, a) => s + a.max, 0);
    examScore = max ? (answers.reduce((s, a) => s + a.earned, 0) / max) * 100 : 0;
  }
  const raw = examScore === undefined ? rubric : PROGRESSION.examWeight * examScore + (1 - PROGRESSION.examWeight) * rubric;
  const score = Math.round(raw);
  return {
    rubricScore: Math.round(rubric),
    examScore: examScore === undefined ? undefined : Math.round(examScore),
    score,
    passed: score >= quest.passThreshold && failedRequired.length === 0,
    answers,
    failedRequired,
  };
}

/** Retroalimentación local y verificable de una evaluación (no es IA). */
export function evaluationFeedback(quest: Pick<Quest, 'criteria' | 'passThreshold' | 'assessment'>, result: EvaluationScore, levels: Map<string, CriterionLevel>): string {
  const lines: string[] = [];
  lines.push(
    result.passed
      ? `Misión superada con ${result.score}/100 (mínimo ${quest.passThreshold}).`
      : `Misión no superada: ${result.score}/100 (mínimo ${quest.passThreshold}).`,
  );
  const met = quest.criteria.filter((c) => levels.get(c.id) === 'met').length;
  lines.push(`Criterios cumplidos: ${met} de ${quest.criteria.length} · rúbrica ${result.rubricScore}/100.`);
  if (result.examScore !== undefined) {
    const earned = round1(result.answers.reduce((s, a) => s + a.earned, 0));
    const max = result.answers.reduce((s, a) => s + a.max, 0);
    lines.push(`Preguntas: ${earned} de ${max} puntos (${result.examScore}/100).`);
  }
  if (result.failedRequired.length) {
    lines.push(`Obligatorio sin cumplir: ${result.failedRequired.map((c) => `«${c.text}»`).join(', ')}.`);
  }
  if (!result.passed) {
    const weakest = quest.criteria.filter((c) => levels.get(c.id) !== 'met').map((c) => c.text)[0];
    lines.push(
      quest.assessment
        ? `Repasa los temas de las preguntas falladas${weakest ? ` y trabaja «${weakest}»` : ''}. Podrás reintentarlo en ${PROGRESSION.examRetryCooldownHours} horas.`
        : `Mejora tu evidencia${weakest ? ` en «${weakest}»` : ''} y vuelve a entregar: añade al menos una evidencia nueva.`,
    );
  }
  return lines.join('\n');
}

const retryFmt = new Intl.DateTimeFormat('es', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

export interface ResubmitCheck {
  allowed: boolean;
  reason?: string;
  /** Para exámenes: momento en que se podrá reintentar. */
  retryAt?: string;
}

/**
 * Tras una evaluación no superada en el mismo ciclo, volver a entregar exige
 * evidencia distinta de la ya evaluada (quitar y volver a añadir la misma no
 * cuenta) o, si la misión tiene examen, esperar el tiempo de repaso.
 */
export function canResubmit(
  quest: Pick<Quest, 'assessment'>,
  lastFailed: Pick<Evaluation, 'createdAt' | 'evidenceFingerprints'> | undefined,
  evidence: Array<Pick<Evidence, 'fingerprint' | 'createdAt'>>,
  now: Date = new Date(),
): ResubmitCheck {
  if (!lastFailed) return { allowed: true };
  if (quest.assessment) {
    const retryAt = new Date(new Date(lastFailed.createdAt).getTime() + PROGRESSION.examRetryCooldownHours * 3_600_000);
    if (now < retryAt) {
      return {
        allowed: false,
        reason: `Podrás reintentar la evaluación desde el ${retryFmt.format(retryAt)}. Usa ese tiempo para repasar.`,
        retryAt: retryAt.toISOString(),
      };
    }
    return { allowed: true };
  }
  const evaluated = lastFailed.evidenceFingerprints ? new Set(lastFailed.evidenceFingerprints) : undefined;
  const fresh = evidence.some((e) => (evaluated ? !evaluated.has(e.fingerprint) : e.createdAt > lastFailed.createdAt));
  if (!fresh) {
    return { allowed: false, reason: 'Para volver a entregar, añade al menos una evidencia nueva que mejore tu entrega anterior.' };
  }
  return { allowed: true };
}
