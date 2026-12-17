/**
 * Envuelve una operación que puede dar recompensas: compara niveles antes y
 * después, revisa logros, registra notificaciones y devuelve los eventos.
 */
import { checkAchievements } from './achievementService';
import type { RewardEvent } from './events';
import { postRewardNotifications } from './messageService';
import { diffLevels, snapshotLevels } from './progressService';

export async function withRewards<T>(operation: () => Promise<{ result: T; events: RewardEvent[] }>): Promise<{ result: T; events: RewardEvent[] }> {
  const before = await snapshotLevels();
  const { result, events } = await operation();
  const after = await snapshotLevels();
  const levelEvents = diffLevels(before, after);
  const achievements = await checkAchievements();
  const all: RewardEvent[] = [...events, ...levelEvents, ...achievements.map((a) => ({ type: 'achievement' as const, achievementId: a.id }))];
  await postRewardNotifications(all);
  return { result, events: all };
}
