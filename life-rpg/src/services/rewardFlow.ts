/**
 * Envuelve una operación que puede dar recompensas: compara niveles antes y
 * después, revisa logros y Pruebas de Rango, registra notificaciones y
 * devuelve los eventos.
 */
import { checkAchievements } from './achievementService';
import type { RewardEvent } from './events';
import { postRewardNotifications } from './messageService';
import { diffLevels, snapshotLevels } from './progressService';
import { ensureRankTrial } from './rankService';

export async function withRewards<T>(operation: () => Promise<{ result: T; events: RewardEvent[] }>): Promise<{ result: T; events: RewardEvent[] }> {
  const before = await snapshotLevels();
  const { result, events } = await operation();
  const after = await snapshotLevels();
  const levelEvents = diffLevels(before, after);
  const achievements = await checkAchievements();
  // Tras subir de nivel o completar misiones pueden cumplirse los hitos del siguiente rango.
  const trials = await ensureRankTrial();
  const all: RewardEvent[] = [...events, ...levelEvents, ...achievements.map((a) => ({ type: 'achievement' as const, achievementId: a.id })), ...trials];
  await postRewardNotifications(all);
  return { result, events: all };
}

/**
 * Revisa recompensas pendientes sin otra operación: logros y Pruebas de Rango
 * que se cumplen por cambios que no dan XP (p. ej. el ritmo de progresión) o
 * por datos de una versión anterior. Se ejecuta al arrancar.
 */
export async function checkPendingRewards(): Promise<RewardEvent[]> {
  const { events } = await withRewards(async () => ({ result: undefined, events: [] as RewardEvent[] }));
  return events;
}

/**
 * Botón «Generar Prueba de Rango» del perfil: un nuevo intento cuando se
 * cumplen los hitos y no hay ninguna prueba abierta (p. ej. tras archivarla).
 */
export async function requestRankTrial(): Promise<RewardEvent[]> {
  const events = await ensureRankTrial({ manual: true });
  await postRewardNotifications(events);
  return events;
}
