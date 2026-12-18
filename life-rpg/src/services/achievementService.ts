import { db } from '@/db/db';
import { emptyStats, newlyUnlocked, type AchievementDef, type AchievementStats } from '@/domain/achievements';
import { SKILL_IDS } from '@/domain/schemas';
import { isoToLocalDateKey, nowIso } from '@/lib/dates';
import { loadProgressSnapshot } from './progressService';

const MIN_REFLECTION_CHARS = 15;

/** Estadísticas que alimentan las condiciones de los logros. */
export async function computeAchievementStats(): Promise<AchievementStats> {
  const stats = emptyStats();
  const [playerCount, evaluations, quests, logs, goals, subSkills, progress] = await Promise.all([
    db.players.count(),
    db.evaluations.toArray(),
    db.quests.toArray(),
    db.dailyLogs.toArray(),
    db.goals.toArray(),
    db.subSkills.toArray(),
    loadProgressSnapshot(),
  ]);
  stats.hasPlayer = playerCount > 0;
  const questById = new Map(quests.map((q) => [q.id, q]));
  const active = new Set<string>();

  for (const e of evaluations) {
    if (!e.passed) continue;
    const q = questById.get(e.questId);
    stats.completedQuests += 1;
    stats.completionDates.push(e.createdAt);
    active.add(isoToLocalDateKey(e.createdAt));
    if (q) {
      stats.completedBySkill[q.skillId] += 1;
      stats.completedByCategory[q.category] += 1;
    }
  }
  for (const log of logs) {
    stats.logsBySkill[log.skillId] += 1;
    if ((log.reflection ?? '').trim().length >= MIN_REFLECTION_CHARS) stats.logsWithReflection += 1;
    active.add(log.date);
  }
  stats.activeDates = [...active].sort();
  stats.maxSkillLevel = Math.max(...SKILL_IDS.map((id) => progress.skills[id].level.level));
  stats.maxSubSkillTier = Math.max(0, ...subSkills.map((s) => s.tier));
  stats.goalsWithAcceptedQuests = goals.filter((g) => quests.some((q) => q.goalId === g.id && q.acceptedAt)).length;
  stats.rank = progress.rank;
  return stats;
}

/** Desbloquea los logros cuya condición ya se cumple. Devuelve solo los nuevos. */
export async function checkAchievements(): Promise<AchievementDef[]> {
  const stats = await computeAchievementStats();
  const unlocked = new Set((await db.achievements.toArray()).map((a) => a.id));
  const fresh = newlyUnlocked(stats, unlocked);
  if (fresh.length) {
    const now = nowIso();
    await db.achievements.bulkPut(fresh.map((a) => ({ id: a.id, unlockedAt: now })));
  }
  return fresh;
}
