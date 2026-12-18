/**
 * Rangos E → S.
 *
 * Un rango NO se obtiene solo con XP. Para ascender se deben cumplir hitos de
 * progreso (nivel, skills desarrolladas, misiones, exámenes/bosses superados y
 * días activos) y después superar una Prueba de Rango: una misión BOSS
 * evaluada. El rango se deriva de las pruebas completadas; nunca se guarda.
 */
import { RANKS, type Rank, type SkillId } from './schemas';

export const RANK_ORDER: readonly Rank[] = RANKS;

export interface RankInfo {
  title: string;
  description: string;
  /** Color de acento del emblema. */
  color: string;
}

export const RANK_INFO: Record<Rank, RankInfo> = {
  E: { title: 'Despierto', description: 'Acabas de despertar. Todo empieza con el primer registro.', color: '#8b97bd' },
  D: { title: 'Iniciado', description: 'Conviertes intenciones en acciones con constancia.', color: '#6aa6ff' },
  C: { title: 'Forjado', description: 'Dominas lo básico y puedes enseñarlo.', color: '#3fd8ff' },
  B: { title: 'Veterano', description: 'Integras varias habilidades en proyectos reales.', color: '#a78bfa' },
  A: { title: 'Élite', description: 'Diseñas y sostienes planes de dominio a largo plazo.', color: '#e879f9' },
  S: { title: 'Leyenda', description: 'Creas valor para otros integrando todo lo aprendido.', color: '#ffd27a' },
};

export interface RankRequirement {
  playerLevel: number;
  skillsAtLevel: { count: number; level: number };
  completedQuests: number;
  bossOrExamPassed: number;
  activeDays: number;
}

export const RANK_REQUIREMENTS: Record<Exclude<Rank, 'E'>, RankRequirement> = {
  D: { playerLevel: 4, skillsAtLevel: { count: 3, level: 2 }, completedQuests: 5, bossOrExamPassed: 0, activeDays: 7 },
  C: { playerLevel: 8, skillsAtLevel: { count: 5, level: 3 }, completedQuests: 15, bossOrExamPassed: 1, activeDays: 21 },
  B: { playerLevel: 12, skillsAtLevel: { count: 6, level: 5 }, completedQuests: 35, bossOrExamPassed: 3, activeDays: 45 },
  A: { playerLevel: 16, skillsAtLevel: { count: 7, level: 7 }, completedQuests: 70, bossOrExamPassed: 6, activeDays: 90 },
  S: { playerLevel: 20, skillsAtLevel: { count: 8, level: 9 }, completedQuests: 120, bossOrExamPassed: 10, activeDays: 150 },
};

/** Rango actual: el más alto cuya prueba (y todas las anteriores) está superada. */
export function rankFromTrials(completedTrials: Iterable<Rank>): Rank {
  const done = new Set(completedTrials);
  let rank: Rank = 'E';
  for (const r of RANK_ORDER.slice(1)) {
    if (!done.has(r)) break;
    rank = r;
  }
  return rank;
}

export function nextRank(rank: Rank): Rank | undefined {
  const i = RANK_ORDER.indexOf(rank);
  return RANK_ORDER[i + 1];
}

export interface RankStats {
  playerLevel: number;
  skillLevels: number[];
  completedQuests: number;
  bossOrExamPassed: number;
  activeDays: number;
}

export interface RequirementCheck {
  id: string;
  label: string;
  current: number;
  required: number;
  met: boolean;
}

export function evaluateRankRequirements(target: Exclude<Rank, 'E'>, stats: RankStats): RequirementCheck[] {
  const req = RANK_REQUIREMENTS[target];
  const skillsAt = stats.skillLevels.filter((l) => l >= req.skillsAtLevel.level).length;
  const checks: RequirementCheck[] = [
    { id: 'playerLevel', label: `Nivel general ${req.playerLevel}`, current: stats.playerLevel, required: req.playerLevel, met: false },
    {
      id: 'skills',
      label: `${req.skillsAtLevel.count} skills en nivel ${req.skillsAtLevel.level} o más`,
      current: skillsAt,
      required: req.skillsAtLevel.count,
      met: false,
    },
    { id: 'quests', label: `${req.completedQuests} misiones completadas`, current: stats.completedQuests, required: req.completedQuests, met: false },
    {
      id: 'trials',
      label: `${req.bossOrExamPassed} exámenes o bosses superados`,
      current: stats.bossOrExamPassed,
      required: req.bossOrExamPassed,
      met: false,
    },
    { id: 'days', label: `${req.activeDays} días con actividad`, current: stats.activeDays, required: req.activeDays, met: false },
  ];
  return checks.filter((c) => c.required > 0).map((c) => ({ ...c, met: c.current >= c.required }));
}

/* ------------------------------------------------------------------ */
/* Pruebas de rango (plantillas)                                       */
/* ------------------------------------------------------------------ */

export interface TrialTemplate {
  title: string;
  description: (skillName: string) => string;
  objective: (skillName: string) => string;
  estimatedMinutes: number;
  evaluationMethod: 'project' | 'open_questions' | 'deliverable';
  criteria: Array<{ text: string; weight: number; required: boolean }>;
  evidence: Array<{ kind: 'text' | 'link' | 'image' | 'log' | 'any'; description: string; minChars?: number }>;
  openQuestions?: Array<{ prompt: string; keyPoints: string[] }>;
  /** Cuántos días se dan para completarla. */
  days: number;
}

export const RANK_TRIALS: Record<Exclude<Rank, 'E'>, TrialTemplate> = {
  D: {
    title: 'Prueba de Rango D · El Umbral',
    description: (s) =>
      `THE SYSTEM detectó que cumples los hitos del rango D. Demuestra que conviertes una intención en resultados: diseña y ejecuta un mini proyecto de 3 días en ${s}.`,
    objective: (s) => `Planificar, ejecutar y documentar un mini proyecto de 3 días en ${s}.`,
    estimatedMinutes: 180,
    evaluationMethod: 'project',
    days: 7,
    criteria: [
      { text: 'Definí un objetivo concreto y medible para el mini proyecto', weight: 3, required: true },
      { text: 'Trabajé en él al menos 3 días distintos y lo registré en el diario', weight: 3, required: true },
      { text: 'El resultado está documentado con evidencia verificable', weight: 2, required: false },
      { text: 'Mi reflexión identifica qué aprendí y cuál es mi siguiente paso', weight: 2, required: true },
    ],
    evidence: [
      { kind: 'text', description: 'Informe: objetivo, qué hiciste cada día, resultado y aprendizaje', minChars: 300 },
      { kind: 'any', description: 'Evidencia del resultado (enlace, imagen o registro del diario)' },
    ],
  },
  C: {
    title: 'Prueba de Rango C · El Maestro Interior',
    description: (s) =>
      `Quien domina algo puede enseñarlo. Elige un tema de ${s} que hayas trabajado y explícalo con tus palabras a otra persona o por escrito, como si fueras su mentor.`,
    objective: (s) => `Enseñar un tema de ${s} con claridad, ejemplos y una práctica para el aprendiz.`,
    estimatedMinutes: 150,
    evaluationMethod: 'open_questions',
    days: 10,
    criteria: [
      { text: 'La explicación es correcta y usa mis propias palabras', weight: 3, required: true },
      { text: 'Incluye al menos dos ejemplos concretos', weight: 2, required: true },
      { text: 'Propone un ejercicio práctico para quien aprende', weight: 2, required: false },
      { text: 'Recibí retroalimentación o la busqué activamente', weight: 1, required: false },
    ],
    evidence: [
      { kind: 'text', description: 'Guía escrita del tema (mínimo 600 caracteres)', minChars: 600 },
      { kind: 'any', description: 'Evidencia de que la compartiste (enlace, imagen o registro)' },
    ],
    openQuestions: [
      { prompt: '¿Cuál es la idea central del tema que enseñaste?', keyPoints: ['Definición precisa', 'Por qué importa'] },
      { prompt: '¿Qué malentendido común aclaraste y cómo?', keyPoints: ['Error identificado', 'Corrección explicada'] },
      { prompt: '¿Qué aprendiste tú al enseñarlo?', keyPoints: ['Laguna propia detectada', 'Ajuste para la próxima vez'] },
    ],
  },
  B: {
    title: 'Prueba de Rango B · La Convergencia',
    description: (s) =>
      `Las habilidades se vuelven poder cuando se combinan. Ejecuta durante dos semanas un proyecto real que integre ${s} con al menos otras dos skills.`,
    objective: () => 'Completar un proyecto de 2 semanas que combine 3 skills, con entregable y retrospectiva.',
    estimatedMinutes: 600,
    evaluationMethod: 'project',
    days: 21,
    criteria: [
      { text: 'El proyecto integra claramente tres skills', weight: 3, required: true },
      { text: 'Existe un entregable terminado y verificable', weight: 3, required: true },
      { text: 'Hubo trabajo sostenido durante dos semanas', weight: 2, required: true },
      { text: 'La retrospectiva analiza decisiones, errores y mejoras', weight: 2, required: false },
    ],
    evidence: [
      { kind: 'text', description: 'Retrospectiva del proyecto (mínimo 800 caracteres)', minChars: 800 },
      { kind: 'link', description: 'Enlace o imagen del entregable' },
      { kind: 'log', description: 'Registro de diario de una sesión de trabajo' },
    ],
  },
  A: {
    title: 'Prueba de Rango A · El Estratega',
    description: (s) =>
      `La élite no depende de la motivación: depende de sistemas. Diseña un plan de dominio de 30 días en ${s}, sosténlo y mide el resultado.`,
    objective: (s) => `Diseñar, ejecutar y medir un plan de dominio de 30 días en ${s}.`,
    estimatedMinutes: 900,
    evaluationMethod: 'deliverable',
    days: 40,
    criteria: [
      { text: 'El plan define métricas antes de empezar', weight: 2, required: true },
      { text: 'Hay registros en al menos 20 de los 30 días', weight: 3, required: true },
      { text: 'Comparo resultados con el punto de partida usando evidencia', weight: 3, required: true },
      { text: 'Ajusté el plan a mitad de camino con base en datos', weight: 2, required: false },
    ],
    evidence: [
      { kind: 'text', description: 'Informe final: plan, métricas, resultados y ajustes (mínimo 1000 caracteres)', minChars: 1000 },
      { kind: 'any', description: 'Evidencia del antes y el después' },
    ],
  },
  S: {
    title: 'Prueba de Rango S · La Leyenda',
    description: (s) =>
      `Una leyenda deja algo para los demás. Crea y comparte algo valioso —un proyecto, una charla, un recurso— que integre ${s} y al menos cuatro skills más.`,
    objective: () => 'Crear y compartir una obra que aporte valor a otras personas e integre cinco skills.',
    estimatedMinutes: 1800,
    evaluationMethod: 'project',
    days: 60,
    criteria: [
      { text: 'La obra está terminada y fue compartida con otras personas', weight: 3, required: true },
      { text: 'Integra de forma visible al menos cinco skills', weight: 3, required: true },
      { text: 'Aporta valor demostrable a otras personas', weight: 3, required: true },
      { text: 'La reflexión final conecta el camino recorrido desde el rango E', weight: 1, required: false },
    ],
    evidence: [
      { kind: 'text', description: 'Memoria de la obra y su impacto (mínimo 1200 caracteres)', minChars: 1200 },
      { kind: 'link', description: 'Enlace a la obra compartida' },
      { kind: 'any', description: 'Evidencia de que otras personas la usaron o comentaron (imagen, enlace o registro)' },
    ],
  },
};

/** Skill con más XP: la prueba de rango se centra en tu mayor fortaleza. */
export function strongestSkill(xpBySkill: Record<SkillId, number>): SkillId {
  let best: SkillId = 'strategy';
  let max = -1;
  for (const [id, xp] of Object.entries(xpBySkill) as Array<[SkillId, number]>) {
    if (xp > max) {
      max = xp;
      best = id;
    }
  }
  return best;
}
