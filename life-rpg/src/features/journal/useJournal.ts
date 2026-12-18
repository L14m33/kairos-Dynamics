import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { logRewardKey } from '@/domain/logRules';
import { SKILL_IDS, type DailyLog, type SkillId, type SubSkill, type XPTransaction } from '@/domain/schemas';
import { toLocalDateKey } from '@/lib/dates';

export interface SkillJournal {
  /** Registros de la skill, del más reciente al más antiguo. */
  logs: DailyLog[];
  /** Transacciones de XP de la skill (diario y misiones). */
  transactions: XPTransaction[];
  subSkills: SubSkill[];
  /** XP otorgada por cada registro. */
  xpByLog: Map<string, number>;
  /** Número de evidencias adjuntas a cada registro. */
  evidenceByLog: Map<string, number>;
  /** ¿Ya se ganó hoy la XP del diario de esta skill? */
  rewardedToday: boolean;
}

export const sortLogsRecent = (a: DailyLog, b: DailyLog) =>
  a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date);

/** Todo lo que necesitan las pestañas del diario de una skill, en vivo. */
export function useSkillJournal(skillId: SkillId): SkillJournal | undefined {
  return useLiveQuery(async () => {
    const [logs, transactions, subSkills, evidenceLogIds, rewardedToday] = await Promise.all([
      db.dailyLogs.where('skillId').equals(skillId).toArray(),
      db.xpTransactions.where('skillId').equals(skillId).toArray(),
      db.subSkills.where('skillId').equals(skillId).toArray(),
      // Solo las claves del índice: no carga las imágenes de las evidencias.
      db.evidence.orderBy('logId').keys(),
      db.xpTransactions.where('dedupeKey').equals(logRewardKey(skillId, toLocalDateKey())).count(),
    ]);
    logs.sort(sortLogsRecent);
    const ids = new Set(logs.map((l) => l.id));
    const xpByLog = new Map<string, number>();
    for (const t of transactions) {
      if (t.sourceType === 'daily_log' && t.logId) xpByLog.set(t.logId, (xpByLog.get(t.logId) ?? 0) + t.amount);
    }
    const evidenceByLog = new Map<string, number>();
    for (const key of evidenceLogIds) {
      const id = String(key);
      if (ids.has(id)) evidenceByLog.set(id, (evidenceByLog.get(id) ?? 0) + 1);
    }
    subSkills.sort((a, b) => (a.origin === b.origin ? a.createdAt.localeCompare(b.createdAt) : a.origin === 'seed' ? -1 : 1));
    return { logs, transactions, subSkills, xpByLog, evidenceByLog, rewardedToday: rewardedToday > 0 };
  }, [skillId]);
}

/** Skills cuya XP de diario de hoy ya se obtuvo. */
export function useTodayJournalRewards(): Set<SkillId> | undefined {
  return useLiveQuery(async () => {
    const today = toLocalDateKey();
    const keys = SKILL_IDS.map((id) => logRewardKey(id, today));
    const found = await db.xpTransactions.where('dedupeKey').anyOf(keys).toArray();
    return new Set(found.map((t) => t.skillId));
  }, []);
}
