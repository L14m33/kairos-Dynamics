/**
 * Pruebas de Rango.
 *
 * Cuando el jugador cumple TODOS los hitos del siguiente rango, THE SYSTEM
 * genera una misión BOSS evaluada (una sola abierta a la vez). El rango sube
 * únicamente al superarla con evidencia: nunca por XP ni por tiempo.
 */
import { db } from '@/db/db';
import { PROGRESSION } from '@/domain/progression';
import { evaluateRankRequirements, nextRank, RANK_TRIALS, strongestSkill, type RequirementCheck } from '@/domain/ranks';
import { SKILL_IDS, type Quest, type Rank, type SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addDays, toLocalDateKey } from '@/lib/dates';
import type { RewardEvent } from './events';
import { loadProgressSnapshot } from './progressService';
import { createQuest, type QuestInput } from './questService';
import { computePlayerStats } from './statsService';

export type TrialRank = Exclude<Rank, 'E'>;

const TRIAL_RANKS: TrialRank[] = ['D', 'C', 'B', 'A', 'S'];

export interface RankStatus {
  rank: Rank;
  /** Siguiente rango (no existe en S). */
  target?: TrialRank;
  checks: RequirementCheck[];
  /** Todos los hitos del siguiente rango están cumplidos. */
  ready: boolean;
  /** Prueba más reciente del siguiente rango, si existe. */
  trial?: Quest;
  /** Pruebas superadas, de la más antigua a la más reciente. */
  passed: Array<{ rank: TrialRank; questId: string; completedAt?: string }>;
}

/** Una prueba sigue abierta mientras no se complete ni se archive (rechazada incluida: se puede reconsiderar). */
export const isOpenTrial = (quest: Pick<Quest, 'status'>) => quest.status !== 'completed' && quest.status !== 'archived';

const isPassedTrial = (quest: Pick<Quest, 'status' | 'archivedFrom'>) => quest.status === 'completed' || quest.archivedFrom === 'completed';

/** Contenido de la misión de una Prueba de Rango, centrada en la skill indicada. */
export function trialQuestInput(target: TrialRank, skillId: SkillId, today: string = toLocalDateKey()): QuestInput {
  const t = RANK_TRIALS[target];
  const skill = SKILLS[skillId].name;
  return {
    title: t.title,
    description: t.description(skill),
    objective: t.objective(skill),
    skillId,
    category: 'boss',
    difficulty: target,
    estimatedMinutes: t.estimatedMinutes,
    deadline: addDays(today, t.days),
    evaluationMethod: t.evaluationMethod,
    criteria: t.criteria.map((c) => ({ ...c })),
    evidenceRequirements: t.evidence.map((e) => ({ ...e })),
    assessment: t.openQuestions
      ? {
          questions: t.openQuestions.map((q) => ({ type: 'open' as const, prompt: q.prompt, keyPoints: [...q.keyPoints], points: 2 })),
          note: 'Responde con tus palabras; después revisas tú mismo los puntos clave.',
        }
      : undefined,
    passThreshold: PROGRESSION.defaultPassThreshold,
    recurrence: 'none',
  };
}

/** Rango actual, hitos del siguiente y estado de su prueba. */
export async function loadRankStatus(): Promise<RankStatus> {
  const [progress, stats, trials] = await Promise.all([
    loadProgressSnapshot(),
    computePlayerStats(),
    db.quests.where('rankTrial').anyOf(TRIAL_RANKS).toArray(),
  ]);
  const passed = trials
    .filter(isPassedTrial)
    .map((q) => ({ rank: q.rankTrial as TrialRank, questId: q.id, completedAt: q.completedAt }))
    .sort((a, b) => TRIAL_RANKS.indexOf(a.rank) - TRIAL_RANKS.indexOf(b.rank));
  const target = nextRank(progress.rank) as TrialRank | undefined;
  if (!target) return { rank: progress.rank, checks: [], ready: false, passed };
  const checks = evaluateRankRequirements(target, {
    playerLevel: progress.player.level,
    skillLevels: SKILL_IDS.map((id) => progress.skills[id].level.level),
    completedQuests: stats.completedQuests,
    bossOrExamPassed: stats.bossOrExamPassed,
    activeDays: stats.activeDays,
  });
  const trial = trials.filter((q) => q.rankTrial === target).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return { rank: progress.rank, target, checks, ready: checks.every((c) => c.met), trial, passed };
}

/**
 * Si se cumplen los hitos del siguiente rango, crea su prueba (disponible, para
 * que el jugador decida cuándo aceptarla).
 *
 * - Automática (tras cada recompensa y al arrancar): solo si nunca se generó
 *   una para ese rango. Archivarla no hace que reaparezca sola.
 * - Manual (botón del panel de rango): un nuevo intento si no hay ninguna
 *   abierta (p. ej. tras archivar la anterior).
 *
 * Idempotente: la comprobación y la creación van en una misma transacción y el
 * id es fijo por intento, así que dos llamadas simultáneas nunca crean dos pruebas.
 */
export async function ensureRankTrial(options: { manual?: boolean } = {}): Promise<RewardEvent[]> {
  return db.transaction('rw', db.tables, async () => {
    const status = await loadRankStatus();
    if (!status.target || !status.ready) return [];
    if (status.trial && (!options.manual || isOpenTrial(status.trial))) return [];
    const progress = await loadProgressSnapshot();
    const xpBySkill = Object.fromEntries(SKILL_IDS.map((id) => [id, progress.skills[id].xp])) as Record<SkillId, number>;
    const attempt = (await db.quests.where('rankTrial').equals(status.target).count()) + 1;
    const { quest } = await createQuest(trialQuestInput(status.target, strongestSkill(xpBySkill)), {
      origin: 'system_local',
      rankTrial: status.target,
      id: `rank-trial-${status.target.toLowerCase()}-${attempt}`,
    });
    return [{ type: 'rank_trial_available', rank: status.target, questId: quest.id }];
  });
}
