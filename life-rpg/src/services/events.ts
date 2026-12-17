import type { Rank, SkillId } from '@/domain/schemas';

/** Eventos de recompensa que la interfaz celebra en el overlay y THE SYSTEM registra como notificación. */
export type RewardEvent =
  | { type: 'awakening'; name: string }
  | { type: 'quest_completed'; questId: string; questTitle: string; score: number }
  | { type: 'xp'; skillId: SkillId; amount: number; reason: string }
  | { type: 'skill_level_up'; skillId: SkillId; from: number; to: number }
  | { type: 'player_level_up'; from: number; to: number }
  | { type: 'achievement'; achievementId: string }
  | { type: 'rank_trial_available'; rank: Rank; questId: string }
  | { type: 'rank_up'; rank: Rank }
  | { type: 'subskill_tier_up'; skillId: SkillId; subSkillName: string; tier: number };
