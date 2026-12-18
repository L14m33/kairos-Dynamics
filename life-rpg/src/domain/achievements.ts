/**
 * Logros. Las definiciones (nombre, descripción, icono, condición) viven aquí;
 * la base de datos solo guarda qué logro se desbloqueó y cuándo.
 */
import { SKILL_IDS, type QuestCategory, type Rank, type SkillId } from './schemas';
import { diffDays, isoWeekKey } from '@/lib/dates';
import { RANK_ORDER } from './ranks';

export type AchievementIcon =
  | 'sparkles'
  | 'swords'
  | 'book'
  | 'calendar'
  | 'knight'
  | 'cpu'
  | 'trending'
  | 'calendarRange'
  | 'orbit'
  | 'eye'
  | 'graduation'
  | 'shield'
  | 'map'
  | 'gem'
  | 'crown';

export interface AchievementStats {
  hasPlayer: boolean;
  /** Completaciones = evaluaciones aprobadas (una misión recurrente cuenta en cada ciclo). */
  completedQuests: number;
  completedBySkill: Record<SkillId, number>;
  completedByCategory: Record<QuestCategory, number>;
  logsBySkill: Record<SkillId, number>;
  logsWithReflection: number;
  /** Fechas locales (AAAA-MM-DD) con algún registro o misión completada, sin repetir. */
  activeDates: string[];
  /** Fechas ISO de cada completación, para calcular misiones por semana. */
  completionDates: string[];
  maxSkillLevel: number;
  maxSubSkillTier: number;
  goalsWithAcceptedQuests: number;
  rank: Rank;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  /** Condición legible para el jugador. */
  condition: string;
  icon: AchievementIcon;
  /** Skill Points de recompensa. */
  skillPoints: number;
  check: (s: AchievementStats) => boolean;
  progress?: (s: AchievementStats) => { current: number; target: number };
}

export function emptyStats(): AchievementStats {
  const zeroSkills = () => Object.fromEntries(SKILL_IDS.map((id) => [id, 0])) as Record<SkillId, number>;
  return {
    hasPlayer: false,
    completedQuests: 0,
    completedBySkill: zeroSkills(),
    completedByCategory: { main: 0, daily: 0, weekly: 0, side: 0, special: 0, boss: 0, exam: 0 },
    logsBySkill: zeroSkills(),
    logsWithReflection: 0,
    activeDates: [],
    completionDates: [],
    maxSkillLevel: 1,
    maxSubSkillTier: 0,
    goalsWithAcceptedQuests: 0,
    rank: 'E',
  };
}

/** ¿Hay `count` días activos dentro de alguna ventana de `windowDays` días? */
export function hasDenseWindow(sortedDates: string[], count: number, windowDays: number): boolean {
  let start = 0;
  for (let end = 0; end < sortedDates.length; end++) {
    while (diffDays(sortedDates[end]!, sortedDates[start]!) >= windowDays) start++;
    if (end - start + 1 >= count) return true;
  }
  return false;
}

export function maxCompletionsInAWeek(completionIsoDates: string[]): number {
  const perWeek = new Map<string, number>();
  for (const iso of completionIsoDates) {
    const key = isoWeekKey(new Date(iso));
    perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
  }
  return Math.max(0, ...perWeek.values());
}

const sum = (rec: Record<string, number>) => Object.values(rec).reduce((a, b) => a + b, 0);
const rankAtLeast = (rank: Rank, target: Rank) => RANK_ORDER.indexOf(rank) >= RANK_ORDER.indexOf(target);

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_awakening',
    name: 'First Awakening',
    description: 'Respondiste a la llamada de THE SYSTEM.',
    condition: 'Completa el despertar y crea tu jugador.',
    icon: 'sparkles',
    skillPoints: 0,
    check: (s) => s.hasPlayer,
  },
  {
    id: 'first_quest',
    name: 'First Quest',
    description: 'Tu primera misión superó la evaluación.',
    condition: 'Completa una misión evaluada.',
    icon: 'swords',
    skillPoints: 1,
    check: (s) => s.completedQuests >= 1,
    progress: (s) => ({ current: s.completedQuests, target: 1 }),
  },
  {
    id: 'first_skill_level_up',
    name: 'First Skill Level Up',
    description: 'Una de tus estadísticas evolucionó.',
    condition: 'Sube cualquier skill al nivel 2.',
    icon: 'trending',
    skillPoints: 0,
    check: (s) => s.maxSkillLevel >= 2,
  },
  {
    id: 'knowledge_seeker',
    name: 'Knowledge Seeker',
    description: 'La curiosidad es tu arma principal.',
    condition: 'Registra 10 actividades de INTELLIGENCE o CULTURE.',
    icon: 'book',
    skillPoints: 1,
    check: (s) => s.logsBySkill.intelligence + s.logsBySkill.culture >= 10,
    progress: (s) => ({ current: s.logsBySkill.intelligence + s.logsBySkill.culture, target: 10 }),
  },
  {
    id: 'consistency',
    name: 'Consistency',
    description: 'La constancia vence al talento.',
    condition: 'Ten actividad en 7 días distintos dentro de un periodo de 14 días.',
    icon: 'calendar',
    skillPoints: 1,
    check: (s) => hasDenseWindow(s.activeDates, 7, 14),
  },
  {
    id: 'strategic_mind',
    name: 'Strategic Mind',
    description: 'Piensas antes de mover tus piezas.',
    condition: 'Completa 3 misiones de STRATEGY.',
    icon: 'knight',
    skillPoints: 1,
    check: (s) => s.completedBySkill.strategy >= 3,
    progress: (s) => ({ current: s.completedBySkill.strategy, target: 3 }),
  },
  {
    id: 'digital_explorer',
    name: 'Digital Explorer',
    description: 'El mundo digital empieza a obedecerte.',
    condition: 'Registra 5 actividades o completa 2 misiones de TECHNOLOGY.',
    icon: 'cpu',
    skillPoints: 1,
    check: (s) => s.logsBySkill.technology >= 5 || s.completedBySkill.technology >= 2,
  },
  {
    id: 'weekly_progress',
    name: 'Weekly Progress',
    description: 'Una semana de verdadero avance.',
    condition: 'Completa 3 misiones en una misma semana.',
    icon: 'calendarRange',
    skillPoints: 1,
    check: (s) => maxCompletionsInAWeek(s.completionDates) >= 3,
  },
  {
    id: 'inner_eye',
    name: 'Inner Eye',
    description: 'Miras hacia dentro con honestidad.',
    condition: 'Escribe 10 registros con reflexión personal.',
    icon: 'eye',
    skillPoints: 1,
    check: (s) => s.logsWithReflection >= 10,
    progress: (s) => ({ current: s.logsWithReflection, target: 10 }),
  },
  {
    id: 'balanced_soul',
    name: 'Balanced Soul',
    description: 'Ninguna parte de ti quedó olvidada.',
    condition: 'Registra actividad en las ocho skills.',
    icon: 'orbit',
    skillPoints: 2,
    check: (s) => SKILL_IDS.every((id) => s.logsBySkill[id] > 0),
    progress: (s) => ({ current: SKILL_IDS.filter((id) => s.logsBySkill[id] > 0).length, target: 8 }),
  },
  {
    id: 'architect_of_fate',
    name: 'Architect of Fate',
    description: 'Tus objetivos ya tienen un camino.',
    condition: 'Convierte un objetivo en misiones aceptadas.',
    icon: 'map',
    skillPoints: 1,
    check: (s) => s.goalsWithAcceptedQuests >= 1,
  },
  {
    id: 'trial_by_knowledge',
    name: 'Trial by Knowledge',
    description: 'Demostraste lo que sabes bajo evaluación.',
    condition: 'Aprueba una misión de tipo EXAM.',
    icon: 'graduation',
    skillPoints: 1,
    check: (s) => s.completedByCategory.exam >= 1,
  },
  {
    id: 'boss_slayer',
    name: 'Boss Slayer',
    description: 'Superaste un desafío mayor.',
    condition: 'Completa un BOSS CHALLENGE.',
    icon: 'shield',
    skillPoints: 2,
    check: (s) => s.completedByCategory.boss >= 1,
  },
  {
    id: 'specialist',
    name: 'Specialist',
    description: 'Empiezas a dominar un área concreta.',
    condition: 'Sube una subhabilidad al tier Adepto.',
    icon: 'gem',
    skillPoints: 1,
    check: (s) => s.maxSubSkillTier >= 2,
  },
  {
    id: 'quest_veteran',
    name: 'Quest Veteran',
    description: 'Las misiones ya son parte de tu vida.',
    condition: 'Completa 25 misiones.',
    icon: 'swords',
    skillPoints: 2,
    check: (s) => s.completedQuests >= 25,
    progress: (s) => ({ current: s.completedQuests, target: 25 }),
  },
  ...(['D', 'C', 'B', 'A', 'S'] as const).map<AchievementDef>((r) => ({
    id: `rank_${r.toLowerCase()}`,
    name: `Rank ${r} Ascension`,
    description: `Superaste la Prueba de Rango ${r}.`,
    condition: `Alcanza el rango ${r}.`,
    icon: 'crown',
    skillPoints: 2,
    check: (s) => rankAtLeast(s.rank, r),
  })),
];

export const ACHIEVEMENTS_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

/** Skill Points totales otorgados por los logros desbloqueados. */
export function achievementSkillPoints(unlockedIds: Iterable<string>): number {
  let total = 0;
  for (const id of unlockedIds) total += ACHIEVEMENTS_BY_ID.get(id)?.skillPoints ?? 0;
  return total;
}

/** Logros que se cumplen ahora y todavía no estaban desbloqueados. */
export function newlyUnlocked(stats: AchievementStats, unlocked: Set<string>): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => !unlocked.has(a.id) && a.check(stats));
}

export { sum as sumRecord };
