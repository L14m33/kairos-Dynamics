import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { inCurrentCycle } from '@/domain/questRules';
import type { DailyLog, Evaluation, Evidence, Goal, Quest, SubSkill } from '@/domain/schemas';

export interface QuestBoardData {
  quests: Quest[];
  goals: Goal[];
  goalById: Map<string, Goal>;
  /** Misiones aprobadas al menos una vez (incluye ciclos anteriores de las recurrentes). */
  everCompleted: Set<string>;
}

/** Tablero completo de misiones y objetivos (en vivo). */
export function useQuestBoard(): QuestBoardData | undefined {
  return useLiveQuery(async () => {
    const [quests, goals, evaluations] = await Promise.all([
      db.quests.orderBy('createdAt').reverse().toArray(),
      db.goals.orderBy('createdAt').reverse().toArray(),
      db.evaluations.toArray(),
    ]);
    return {
      quests,
      goals,
      goalById: new Map(goals.map((g) => [g.id, g])),
      everCompleted: new Set(evaluations.filter((e) => e.passed).map((e) => e.questId)),
    };
  }, []);
}

export interface QuestDetailData {
  quest: Quest;
  /** Evidencias del ciclo vigente, de la más antigua a la más reciente. */
  evidence: Evidence[];
  /** Evaluaciones de todos los ciclos, de la más reciente a la más antigua. */
  evaluations: Evaluation[];
  goal?: Goal;
  subSkill?: SubSkill;
  /** Registros del diario usados como evidencia. */
  linkedLogs: Map<string, DailyLog>;
}

/** undefined = cargando · null = no existe. */
export function useQuestDetail(id: string | undefined): QuestDetailData | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const quest = await db.quests.get(id);
    if (!quest) return null;
    const [allEvidence, evaluations, goal, subSkill] = await Promise.all([
      db.evidence.where('questId').equals(id).toArray(),
      db.evaluations.where('questId').equals(id).toArray(),
      quest.goalId ? db.goals.get(quest.goalId) : Promise.resolve(undefined),
      quest.subSkillId ? db.subSkills.get(quest.subSkillId) : Promise.resolve(undefined),
    ]);
    const evidence = allEvidence.filter((e) => inCurrentCycle(quest, e)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const logIds = evidence.flatMap((e) => (e.linkedLogId ? [e.linkedLogId] : []));
    const logs = logIds.length ? await db.dailyLogs.bulkGet(logIds) : [];
    return {
      quest,
      evidence,
      evaluations: evaluations.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      goal,
      subSkill,
      linkedLogs: new Map(logs.filter((l): l is DailyLog => !!l).map((l) => [l.id, l])),
    };
  }, [id]);
}
