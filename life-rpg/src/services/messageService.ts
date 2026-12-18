/** Mensajes de THE SYSTEM: notificaciones de juego y respuestas del canal. */
import { db } from '@/db/db';
import { ACHIEVEMENTS_BY_ID } from '@/domain/achievements';
import { SUBSKILL_TIER_NAMES } from '@/domain/progression';
import { RANK_INFO } from '@/domain/ranks';
import { SystemMessageSchema, type SystemMessage } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { nowIso } from '@/lib/dates';
import { uid } from '@/lib/ids';
import type { RewardEvent } from './events';

export type NewMessage = Omit<SystemMessage, 'id' | 'createdAt'> & { createdAt?: string };

let lastStamp = '';

/**
 * Marca de tiempo estrictamente creciente dentro de la pestaña: el canal se ordena
 * por createdAt y dos mensajes en el mismo milisegundo (p. ej. una ráfaga de
 * notificaciones) no deben aparecer en orden aleatorio.
 */
function nextStamp(): string {
  let stamp = nowIso();
  if (stamp <= lastStamp) stamp = new Date(Date.parse(lastStamp) + 1).toISOString();
  lastStamp = stamp;
  return stamp;
}

export async function postMessage(message: NewMessage): Promise<SystemMessage> {
  const record = SystemMessageSchema.parse({ id: uid(), ...message, createdAt: message.createdAt ?? nextStamp() });
  await db.systemMessages.add(record);
  return record;
}

/** Convierte eventos de recompensa en notificaciones permanentes del canal de THE SYSTEM. */
export function notificationFor(event: RewardEvent): NewMessage | null {
  switch (event.type) {
    case 'quest_completed':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'QUEST COMPLETED',
        text: `Misión «${event.questTitle}» superada con ${Math.round(event.score)} / 100 en la evaluación.`,
        source: 'app',
      };
    case 'xp':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'EXPERIENCE ACQUIRED',
        text: `+${event.amount} XP en ${SKILLS[event.skillId].name}. ${event.reason}.`,
        source: 'app',
      };
    case 'skill_level_up':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'SKILL LEVEL UP',
        text: `${SKILLS[event.skillId].name} alcanzó el nivel ${event.to}.`,
        source: 'app',
      };
    case 'player_level_up':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'LEVEL UP',
        text: `Tu nivel general ahora es ${event.to}. Ganaste Skill Points para invertir en subhabilidades.`,
        source: 'app',
      };
    case 'achievement': {
      const def = ACHIEVEMENTS_BY_ID.get(event.achievementId);
      if (!def) return null;
      return {
        role: 'system',
        kind: 'notification',
        banner: 'ACHIEVEMENT UNLOCKED',
        text: `${def.name}: ${def.description}${def.skillPoints ? ` (+${def.skillPoints} Skill Point${def.skillPoints > 1 ? 's' : ''})` : ''}`,
        source: 'app',
      };
    }
    case 'rank_trial_available':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'RANK TRIAL AVAILABLE',
        text: `Cumpliste los hitos del rango ${event.rank}. La Prueba de Rango ${event.rank} está en tu tablero de misiones.`,
        source: 'app',
      };
    case 'rank_up':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'RANK UP',
        text: `Ascendiste al rango ${event.rank} · ${RANK_INFO[event.rank].title}. ${RANK_INFO[event.rank].description}`,
        source: 'app',
      };
    case 'subskill_tier_up':
      return {
        role: 'system',
        kind: 'notification',
        banner: 'SUB-SKILL TIER UP',
        text: `${event.subSkillName} (${SKILLS[event.skillId].name}) alcanzó el tier ${SUBSKILL_TIER_NAMES[event.tier] ?? event.tier}.`,
        source: 'app',
      };
    case 'awakening':
      return null;
  }
}

export async function postRewardNotifications(events: RewardEvent[]): Promise<void> {
  const base = Date.now();
  const records = events
    .map(notificationFor)
    .filter((m): m is NewMessage => m !== null)
    // Marcas de tiempo crecientes para conservar el orden en el canal.
    .map((m, i) => SystemMessageSchema.parse({ id: uid(), createdAt: new Date(base + i).toISOString(), ...m }));
  if (records.length) await db.systemMessages.bulkAdd(records);
}
