/**
 * Instantánea de progreso DERIVADA del registro de XP.
 *
 * Nada de esto se guarda en la base de datos: se recalcula a partir de
 * XPTransaction, subhabilidades, logros y pruebas de rango. Así no hay
 * información duplicada que pueda desincronizarse.
 */
import { SKILL_IDS, type AchievementUnlock, type Pace, type Rank, type SkillId, type SubSkill, type XPTransaction } from './schemas';
import {
  PROGRESSION,
  nextTierRequirement,
  playerLevelFromXp,
  skillLevelFromXp,
  subSkillTierTotalCost,
  type LevelInfo,
} from './progression';
import { rankFromTrials } from './ranks';

export interface SubSkillProgress {
  subSkill: SubSkill;
  xp: number;
  next?: { xp: number; cost: number };
  /** Tiene la XP necesaria para el siguiente tier (los Skill Points se comprueban aparte). */
  xpReady: boolean;
}

export interface SkillProgress {
  skillId: SkillId;
  xp: number;
  level: LevelInfo;
  subSkills: SubSkillProgress[];
}

export interface ProgressSnapshot {
  totalXp: number;
  player: LevelInfo;
  skills: Record<SkillId, SkillProgress>;
  rank: Rank;
  skillPoints: { earned: number; spent: number; available: number };
  pace: Pace;
}

export interface ProgressInput {
  transactions: XPTransaction[];
  subSkills: SubSkill[];
  achievements: AchievementUnlock[];
  /** Skill Points extra que otorgan los logros desbloqueados. */
  achievementSkillPoints: number;
  completedTrials: Rank[];
  pace: Pace;
}

export function sumXpBySkill(transactions: XPTransaction[]): Record<SkillId, number> {
  const out = Object.fromEntries(SKILL_IDS.map((id) => [id, 0])) as Record<SkillId, number>;
  for (const t of transactions) out[t.skillId] += t.amount;
  return out;
}

export function computeProgress(input: ProgressInput): ProgressSnapshot {
  const xpBySkill = sumXpBySkill(input.transactions);
  const xpBySub = new Map<string, number>();
  for (const t of input.transactions) {
    if (t.subSkillId) xpBySub.set(t.subSkillId, (xpBySub.get(t.subSkillId) ?? 0) + t.amount);
  }

  const skills = {} as Record<SkillId, SkillProgress>;
  for (const id of SKILL_IDS) {
    const subs = input.subSkills
      .filter((s) => s.skillId === id)
      .sort((a, b) => (a.origin === b.origin ? a.name.localeCompare(b.name, 'es') : a.origin === 'seed' ? -1 : 1))
      .map<SubSkillProgress>((s) => {
        const xp = xpBySub.get(s.id) ?? 0;
        const next = nextTierRequirement(s.tier);
        return { subSkill: s, xp, next, xpReady: !!next && xp >= next.xp };
      });
    skills[id] = { skillId: id, xp: xpBySkill[id], level: skillLevelFromXp(xpBySkill[id], input.pace), subSkills: subs };
  }

  const totalXp = SKILL_IDS.reduce((sum, id) => sum + xpBySkill[id], 0);
  const player = playerLevelFromXp(totalXp, input.pace);

  const earned =
    SKILL_IDS.reduce((sum, id) => sum + (skills[id].level.level - 1) * PROGRESSION.skillPointsPerSkillLevel, 0) +
    (player.level - 1) * PROGRESSION.skillPointsPerPlayerLevel +
    input.achievementSkillPoints;
  const spent = input.subSkills.reduce((sum, s) => sum + subSkillTierTotalCost(s.tier), 0);

  return {
    totalXp,
    player,
    skills,
    rank: rankFromTrials(input.completedTrials),
    skillPoints: { earned, spent, available: Math.max(0, earned - spent) },
    pace: input.pace,
  };
}
