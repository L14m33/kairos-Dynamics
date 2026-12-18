/** Nombres visibles de categorías, estados, dificultades y métodos de evaluación. */
import type { EvaluationMethod, QuestCategory, QuestStatus, Rank, RequirementKind } from './schemas';

/** Los nombres de juego se muestran en inglés (como en el diseño del juego); la etiqueta, en español. */
export const CATEGORY_INFO: Record<QuestCategory, { name: string; label: string; description: string }> = {
  main: { name: 'MAIN', label: 'Principal', description: 'Avanzan tus objetivos principales.' },
  daily: { name: 'DAILY', label: 'Diaria', description: 'Hábitos breves que se renuevan cada día.' },
  weekly: { name: 'WEEKLY', label: 'Semanal', description: 'Retos que se renuevan cada semana.' },
  side: { name: 'SIDE', label: 'Secundaria', description: 'Exploración y aprendizaje complementario.' },
  special: { name: 'SPECIAL', label: 'Especial', description: 'Desafíos prácticos únicos.' },
  boss: { name: 'BOSS CHALLENGE', label: 'Desafío de jefe', description: 'Grandes pruebas que demuestran dominio.' },
  exam: { name: 'EXAM', label: 'Examen', description: 'Evaluaciones con preguntas que se corrigen.' },
};

export const STATUS_INFO: Record<QuestStatus, { name: string; label: string }> = {
  available: { name: 'AVAILABLE', label: 'Disponible' },
  accepted: { name: 'ACCEPTED', label: 'Aceptada' },
  in_progress: { name: 'IN PROGRESS', label: 'En curso' },
  submitted: { name: 'SUBMITTED', label: 'Entregada' },
  completed: { name: 'COMPLETED', label: 'Completada' },
  rejected: { name: 'REJECTED', label: 'Rechazada' },
  archived: { name: 'ARCHIVED', label: 'Archivada' },
};

export const DIFFICULTY_LABELS: Record<Rank, string> = {
  E: 'Muy fácil',
  D: 'Fácil',
  C: 'Media',
  B: 'Difícil',
  A: 'Muy difícil',
  S: 'Extrema',
};

export const EVALUATION_METHOD_LABELS: Record<EvaluationMethod, string> = {
  research: 'Investigación',
  exam: 'Examen',
  open_questions: 'Preguntas abiertas',
  multiple_choice: 'Opción múltiple',
  true_false: 'Verdadero o falso',
  reading_reflection: 'Lectura y reflexión',
  practical: 'Actividad práctica',
  project: 'Proyecto',
  activity_log: 'Registro de actividad',
  deliverable: 'Entregable verificable',
};

export const REQUIREMENT_KIND_LABELS: Record<RequirementKind, string> = {
  text: 'Texto',
  link: 'Enlace',
  image: 'Imagen',
  log: 'Registro del diario',
  any: 'Cualquier evidencia',
};
