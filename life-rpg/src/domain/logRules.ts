/**
 * Reglas de XP del diario (anti-farming).
 *
 * Un registro otorga XP solo si demuestra aprendizaje, es de hoy o de ayer,
 * no repite casi literalmente un aprendizaje reciente y no se cobró ya la XP
 * del diario de esa skill ese día. Nunca se quita XP: si no cumple, el
 * registro se guarda igual para el historial y los análisis.
 */
import { diffDays } from '@/lib/dates';
import { similarity } from '@/lib/text';
import { PROGRESSION } from './progression';

export type LogRewardCode =
  | 'eligible'
  | 'future'
  | 'already_rewarded_log'
  | 'too_old'
  | 'not_enough_learning'
  | 'already_rewarded_day'
  | 'repetitive';

export interface LogRewardDecision {
  eligible: boolean;
  code: LogRewardCode;
  amount: number;
  message: string;
}

export interface LogRewardContext {
  /** Fecha local de hoy (AAAA-MM-DD). */
  today: string;
  /** ¿Ya hay XP de diario para esta skill en esa fecha? */
  rewardedForDay: boolean;
  /** ¿Este mismo registro ya otorgó XP (al editarlo)? */
  rewardedForLog: boolean;
  /** Aprendizaje + reflexión de los registros recientes de la skill (sin incluir este). */
  recentTexts: string[];
}

/** Texto que demuestra aprendizaje: aprendizaje + reflexión. */
export function learningText(log: { learning?: string; reflection?: string }): string {
  return `${log.learning ?? ''} ${log.reflection ?? ''}`.replace(/\s+/g, ' ').trim();
}

/** Clave única: como máximo una recompensa de diario por skill y día. */
export function logRewardKey(skillId: string, date: string): string {
  return `log:${skillId}:${date}`;
}

const deny = (code: LogRewardCode, message: string): LogRewardDecision => ({ eligible: false, code, amount: 0, message });

export function assessLogReward(log: { date: string; learning?: string; reflection?: string }, ctx: LogRewardContext): LogRewardDecision {
  const age = diffDays(ctx.today, log.date);
  if (age < 0) return deny('future', 'La fecha no puede estar en el futuro.');
  if (ctx.rewardedForLog) return deny('already_rewarded_log', 'Este registro ya otorgó su XP.');
  if (age > PROGRESSION.logMaxAgeDays) {
    return deny('too_old', 'Solo los registros de hoy o de ayer otorgan XP. Se guardará en tu historial y tus análisis.');
  }
  const text = learningText(log);
  if (text.length < PROGRESSION.logMinLearningChars) {
    return deny(
      'not_enough_learning',
      `Para ganar XP, describe qué aprendiste o reflexionaste (mínimo ${PROGRESSION.logMinLearningChars} caracteres entre ambos campos).`,
    );
  }
  if (ctx.rewardedForDay) {
    return deny('already_rewarded_day', 'Ya ganaste la XP del diario de esta skill para ese día. Puedes seguir registrando: todo cuenta para tu historial.');
  }
  const maxSimilarity = ctx.recentTexts.reduce((max, t) => Math.max(max, similarity(t, text)), 0);
  if (maxSimilarity >= PROGRESSION.logNoveltyThreshold) {
    return deny('repetitive', 'Este aprendizaje es casi idéntico a uno reciente. Escribe algo nuevo que hayas descubierto para ganar XP.');
  }
  return { eligible: true, code: 'eligible', amount: PROGRESSION.logXp, message: `Este registro otorga +${PROGRESSION.logXp} XP.` };
}
