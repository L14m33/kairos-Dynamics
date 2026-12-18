/**
 * Fórmula de progresión configurable.
 *
 * Todo el balance numérico de LIFE RPG está en PROGRESSION. Los niveles se
 * DERIVAN de la XP acumulada (nunca se guardan), así que cambiar el ritmo de
 * progresión recalcula los niveles sin tocar la XP ganada.
 */
import type { Pace, QuestCategory, Rank } from './schemas';

export interface CurveConfig {
  /** XP necesaria para pasar del nivel 1 al 2. */
  base: number;
  /** Crecimiento: XP para subir del nivel L = base · L^exponent. */
  exponent: number;
}

export const PROGRESSION = {
  maxLevel: 99,
  skillCurve: { base: 50, exponent: 1.35 } as CurveConfig,
  playerCurve: { base: 120, exponent: 1.42 } as CurveConfig,
  /** Multiplica la XP requerida por nivel según el ritmo elegido por el jugador. */
  paceMultiplier: { relaxed: 0.75, standard: 1, demanding: 1.35 } as Record<Pace, number>,
  /** XP base por dificultad de misión. */
  difficultyBaseXp: { E: 20, D: 35, C: 55, B: 85, A: 130, S: 200 } as Record<Rank, number>,
  /** Multiplicador por categoría de misión. */
  categoryMultiplier: { main: 1.5, daily: 0.5, weekly: 1, side: 0.75, special: 1.25, boss: 2, exam: 1.25 } as Record<
    QuestCategory,
    number
  >,
  /** +10 % de XP por cada 30 minutos estimados, hasta +100 %. */
  timeBonusPer30Min: 0.1,
  timeBonusCap: 1,
  /** XP por un registro de diario con aprendizaje demostrado (una vez por skill y día). */
  logXp: 10,
  /** Antigüedad máxima (días) de un registro para que otorgue XP: hoy o ayer. */
  logMaxAgeDays: 1,
  /** Caracteres mínimos entre aprendizaje y reflexión para demostrar aprendizaje. */
  logMinLearningChars: 20,
  /** Si el aprendizaje se parece ≥ 80 % a uno reciente de la misma skill, no hay XP. */
  logNoveltyThreshold: 0.8,
  logNoveltyWindow: 10,
  skillPointsPerSkillLevel: 1,
  skillPointsPerPlayerLevel: 2,
  /** XP ganada en una subhabilidad necesaria para cada tier (1–4). */
  subSkillTierXp: [40, 120, 300, 600],
  /** Skill Points que cuesta subir a cada tier (1–4). */
  subSkillTierCost: [1, 2, 3, 4],
  /** Peso del examen en la nota final cuando la misión tiene preguntas (el resto es la rúbrica). */
  examWeight: 0.7,
  defaultPassThreshold: 70,
  /** Una respuesta abierta necesita al menos estos caracteres para puntuar sus puntos clave. */
  openAnswerMinChars: 20,
  /** Tras no superar una misión con examen, horas de espera para reintentarlo (tiempo para estudiar). */
  examRetryCooldownHours: 12,
  /** Evidencias mínimas según la dificultad (un examen cuenta como una). */
  minEvidenceByDifficulty: { E: 1, D: 1, C: 1, B: 2, A: 2, S: 3 } as Record<Rank, number>,
  /**
   * Repetir casi la misma misión (título ≥ 80 % similar, misma skill) dentro de
   * 7 días rinde menos: 50 % la segunda vez y 25 % desde la tercera.
   */
  questRepeatSimilarity: 0.8,
  questRepeatWindowDays: 7,
  questRepeatFactors: [1, 0.5, 0.25],
  /** Límites de evidencias por misión y ciclo, y por requisito. */
  maxEvidencePerQuest: 20,
  maxEvidencePerRequirement: 5,
} as const;

export const SUBSKILL_TIER_NAMES = ['Sin entrenar', 'Iniciado', 'Adepto', 'Experto', 'Maestro'] as const;

export const PACE_LABELS: Record<Pace, { label: string; description: string }> = {
  relaxed: { label: 'Relajado', description: 'Se necesita un 25 % menos de XP por nivel.' },
  standard: { label: 'Estándar', description: 'Ritmo equilibrado recomendado.' },
  demanding: { label: 'Exigente', description: 'Se necesita un 35 % más de XP por nivel.' },
};

export interface LevelInfo {
  level: number;
  /** XP acumulada dentro del nivel actual. */
  xpIntoLevel: number;
  /** XP total que pide el nivel actual para subir (0 en el nivel máximo). */
  xpForNext: number;
  /** Progreso dentro del nivel, 0–1. */
  progress: number;
  totalXp: number;
  isMax: boolean;
}

export function xpRequiredForLevel(level: number, curve: CurveConfig, pace: Pace = 'standard'): number {
  return Math.max(1, Math.round(curve.base * Math.pow(level, curve.exponent) * PROGRESSION.paceMultiplier[pace]));
}

/** XP acumulada necesaria para alcanzar `level` desde el nivel 1. */
export function cumulativeXpForLevel(level: number, curve: CurveConfig, pace: Pace = 'standard'): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpRequiredForLevel(l, curve, pace);
  return total;
}

export function levelFromXp(totalXp: number, curve: CurveConfig, pace: Pace = 'standard'): LevelInfo {
  const xp = Math.max(0, Math.floor(totalXp));
  let remaining = xp;
  let level = 1;
  while (level < PROGRESSION.maxLevel) {
    const req = xpRequiredForLevel(level, curve, pace);
    if (remaining < req) {
      return { level, xpIntoLevel: remaining, xpForNext: req, progress: remaining / req, totalXp: xp, isMax: false };
    }
    remaining -= req;
    level += 1;
  }
  return { level, xpIntoLevel: remaining, xpForNext: 0, progress: 1, totalXp: xp, isMax: true };
}

export const skillLevelFromXp = (xp: number, pace: Pace = 'standard') => levelFromXp(xp, PROGRESSION.skillCurve, pace);
export const playerLevelFromXp = (xp: number, pace: Pace = 'standard') => levelFromXp(xp, PROGRESSION.playerCurve, pace);

/** XP potencial de una misión. La calcula siempre la app: ni el jugador ni la IA la fijan a mano. */
export function computeQuestXp(input: { difficulty: Rank; category: QuestCategory; estimatedMinutes: number }): number {
  const base = PROGRESSION.difficultyBaseXp[input.difficulty];
  const mult = PROGRESSION.categoryMultiplier[input.category];
  const bonus = Math.min(PROGRESSION.timeBonusCap, Math.floor(Math.max(0, input.estimatedMinutes) / 30) * PROGRESSION.timeBonusPer30Min);
  return Math.max(1, Math.round(base * mult * (1 + bonus)));
}

/** XP que se otorga al aprobar: proporcional al puntaje de la evaluación. */
export function grantedQuestXp(xpReward: number, score: number): number {
  const s = Math.min(100, Math.max(0, score));
  return Math.max(1, Math.round((xpReward * s) / 100));
}

/** Skill Points totales invertidos para llegar a un tier. */
export function subSkillTierTotalCost(tier: number): number {
  let total = 0;
  for (let t = 0; t < Math.min(tier, PROGRESSION.subSkillTierCost.length); t++) total += PROGRESSION.subSkillTierCost[t]!;
  return total;
}

/** Requisitos para subir una subhabilidad de `tier` a `tier + 1` (undefined si ya es maestra). */
export function nextTierRequirement(tier: number): { xp: number; cost: number } | undefined {
  if (tier >= PROGRESSION.subSkillTierCost.length) return undefined;
  return { xp: PROGRESSION.subSkillTierXp[tier]!, cost: PROGRESSION.subSkillTierCost[tier]! };
}
