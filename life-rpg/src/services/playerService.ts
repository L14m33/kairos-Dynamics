import { db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { PlayerSchema, type Avatar, type Player } from '@/domain/schemas';
import { nowIso } from '@/lib/dates';
import { checkAchievements } from './achievementService';
import type { RewardEvent } from './events';
import { postMessage } from './messageService';
import { seedTutorialQuests } from './tutorialQuests';

export interface AwakenInput {
  name: string;
  title: string;
  avatar: Avatar;
  soundEnabled: boolean;
}

/** Crea al jugador (el «despertar»), los datos base y el primer mensaje de THE SYSTEM. */
export async function awakenPlayer(input: AwakenInput): Promise<RewardEvent[]> {
  await ensureBaseData();
  const now = nowIso();
  const player = PlayerSchema.parse({ id: 'player', name: input.name, title: input.title, avatar: input.avatar, createdAt: now, updatedAt: now });

  await db.transaction('rw', db.players, db.settings, async () => {
    if (await db.players.get('player')) throw new Error('Ya existe un jugador en este dispositivo.');
    await db.players.add(player);
    const settings = await db.settings.get('settings');
    if (settings) await db.settings.put({ ...settings, sound: { ...settings.sound, enabled: input.soundEnabled }, updatedAt: now });
  });

  await postMessage({
    role: 'system',
    kind: 'text',
    banner: 'SYSTEM ONLINE',
    text:
      `Bienvenido, ${player.name}. Has despertado.\n\n` +
      'Desde ahora tus objetivos se convertirán en misiones, y cada actividad que registres en tus diarios hará crecer tus ocho estadísticas. ' +
      'La experiencia solo se obtiene con evidencia y evaluación: aquí no existen atajos.\n\n' +
      'THE SYSTEM opera en MODO LOCAL: mis respuestas se generan con reglas dentro de este dispositivo, sin inteligencia artificial conectada. ' +
      'Escribe un objetivo, por ejemplo «Quiero mejorar mi inglés y alcanzar un nivel B2», y lo convertiré en un plan de misiones.\n\n' +
      'Dejé tres misiones de iniciación en tu tablero de QUESTS. Acéptalas cuando estés listo.',
    source: 'app',
  });
  await seedTutorialQuests();

  const achievements = await checkAchievements();
  return [{ type: 'awakening', name: player.name }, ...achievements.map((a) => ({ type: 'achievement' as const, achievementId: a.id }))];
}

export async function updatePlayer(patch: Partial<Pick<Player, 'name' | 'title' | 'avatar'>>): Promise<Player> {
  const current = await db.players.get('player');
  if (!current) throw new Error('No hay jugador.');
  const next = PlayerSchema.parse({ ...current, ...patch, updatedAt: nowIso() });
  await db.players.put(next);
  return next;
}
