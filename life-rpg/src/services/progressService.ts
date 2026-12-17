import { db } from '@/db/db';
import { achievementSkillPoints } from '@/domain/achievements';
import { computeProgress, type ProgressSnapshot } from '@/domain/progress';
import { SKILL_IDS, type Rank, type SkillId } from '@/domain/schemas';
import type { RewardEvent } from './events';

/** Calcula la instantánea de progreso a partir de la base de datos. */
export async function loadProgressSnapshot(): Promise<ProgressSnapshot> {
  const [transactions, subSkills, achievements, settings, trials] = await Promise.all([
    db.xpTransactions.toArray(),
    db.subSkills.toArray(),
    db.achievements.toArray(),
    db.settings.get('settings'),
    db.quests.where('rankTrial').anyOf(['D', 'C', 'B', 'A', 'S']).toArray(),
  ]);
  const completedTrials = trials
    .filter((q) => q.status === 'completed' || q.archivedFrom === 'completed')
    .map((q) => q.rankTrial as Rank);
  return computeProgress({
    transactions,
    subSkills,
    achievements,
    achievementSkillPoints: achievementSkillPoints(achievements.map((a) => a.id)),
    completedTrials,
    pace: settings?.progressionPace ?? 'standard',
  });
}

export interface LevelSnapshot {
  skillLevels: Record<SkillId, number>;
  playerLevel: number;
  rank: Rank;
}

export async function snapshotLevels(): Promise<LevelSnapshot> {
  const p = await loadProgressSnapshot();
  return {
    skillLevels: Object.fromEntries(SKILL_IDS.map((id) => [id, p.skills[id].level.level])) as Record<SkillId, number>,
    playerLevel: p.player.level,
    rank: p.rank,
  };
}

/** Eventos de subida de nivel entre dos instantáneas. */
export function diffLevels(before: LevelSnapshot, after: LevelSnapshot): RewardEvent[] {
  const events: RewardEvent[] = [];
  for (const id of SKILL_IDS) {
    if (after.skillLevels[id] > before.skillLevels[id]) {
      events.push({ type: 'skill_level_up', skillId: id, from: before.skillLevels[id], to: after.skillLevels[id] });
    }
  }
  if (after.playerLevel > before.playerLevel) events.push({ type: 'player_level_up', from: before.playerLevel, to: after.playerLevel });
  if (after.rank !== before.rank) events.push({ type: 'rank_up', rank: after.rank });
  return events;
}
