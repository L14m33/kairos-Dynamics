/**
 * LIFE RPG — modelo de datos.
 *
 * Los esquemas Zod son la fuente única de verdad: de ellos se derivan los tipos
 * TypeScript (z.infer) y se usan para validar importaciones JSON, respuestas de
 * proveedores de IA y formularios. Ningún dato externo entra a la base de datos
 * sin pasar por aquí.
 */
import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Enumeraciones                                                       */
/* ------------------------------------------------------------------ */

export const SKILL_IDS = [
  'intelligence',
  'physical',
  'finance',
  'technology',
  'social',
  'emotional',
  'culture',
  'strategy',
] as const;
export const SkillIdSchema = z.enum(SKILL_IDS);
export type SkillId = z.infer<typeof SkillIdSchema>;

/** Rangos del jugador y dificultad de misiones comparten la escala E → S. */
export const RANKS = ['E', 'D', 'C', 'B', 'A', 'S'] as const;
export const RankSchema = z.enum(RANKS);
export type Rank = z.infer<typeof RankSchema>;

export const QUEST_CATEGORIES = ['main', 'daily', 'weekly', 'side', 'special', 'boss', 'exam'] as const;
export const QuestCategorySchema = z.enum(QUEST_CATEGORIES);
export type QuestCategory = z.infer<typeof QuestCategorySchema>;

export const QUEST_STATUSES = [
  'available',
  'accepted',
  'in_progress',
  'submitted',
  'completed',
  'rejected',
  'archived',
] as const;
export const QuestStatusSchema = z.enum(QUEST_STATUSES);
export type QuestStatus = z.infer<typeof QuestStatusSchema>;

export const EVALUATION_METHODS = [
  'research',
  'exam',
  'open_questions',
  'multiple_choice',
  'true_false',
  'reading_reflection',
  'practical',
  'project',
  'activity_log',
  'deliverable',
] as const;
export const EvaluationMethodSchema = z.enum(EVALUATION_METHODS);
export type EvaluationMethod = z.infer<typeof EvaluationMethodSchema>;

export const EVIDENCE_KINDS = ['text', 'link', 'image', 'log'] as const;
export const EvidenceKindSchema = z.enum(EVIDENCE_KINDS);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const REQUIREMENT_KINDS = ['text', 'link', 'image', 'log', 'any'] as const;
export const RequirementKindSchema = z.enum(REQUIREMENT_KINDS);
export type RequirementKind = z.infer<typeof RequirementKindSchema>;

/** Quién creó un registro. Nunca se marca como IA algo generado por reglas locales. */
export const ORIGINS = ['manual', 'system_local', 'system_ai'] as const;
export const OriginSchema = z.enum(ORIGINS);
export type Origin = z.infer<typeof OriginSchema>;

export const RECURRENCES = ['none', 'daily', 'weekly'] as const;
export const RecurrenceSchema = z.enum(RECURRENCES);
export type Recurrence = z.infer<typeof RecurrenceSchema>;

/* ------------------------------------------------------------------ */
/* Primitivas                                                          */
/* ------------------------------------------------------------------ */

export const IsoDateTimeSchema = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Fecha y hora inválida');

/** Fecha local del usuario, sin hora: AAAA-MM-DD. */
export const LocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD)');

export const IdSchema = z.string().min(1).max(64);

const timestamps = {
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
};

/** Solo aceptamos imágenes como data URL de formatos seguros. */
export const ImageDataUrlSchema = z
  .string()
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Imagen inválida')
  .max(4_000_000, 'La imagen es demasiado grande');

/** Enlaces: solo http(s), nunca javascript: ni data:. */
export const SafeUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Introduce un enlace válido que empiece con http:// o https://');

/* ------------------------------------------------------------------ */
/* Player                                                              */
/* ------------------------------------------------------------------ */

export const SIGILS = ['flame', 'crown', 'eye', 'moon', 'star', 'sword'] as const;
export const SigilSchema = z.enum(SIGILS);
export type Sigil = z.infer<typeof SigilSchema>;

export const AvatarSchema = z.object({
  sigil: SigilSchema,
  hue: z.number().int().min(0).max(360),
  imageDataUrl: ImageDataUrlSchema.optional(),
});
export type Avatar = z.infer<typeof AvatarSchema>;

export const PlayerSchema = z.object({
  id: z.literal('player'),
  name: z.string().trim().min(1, 'Escribe tu nombre').max(32, 'Máximo 32 caracteres'),
  title: z.string().trim().max(48),
  avatar: AvatarSchema,
  ...timestamps,
});
export type Player = z.infer<typeof PlayerSchema>;

/* ------------------------------------------------------------------ */
/* Skill y SubSkill                                                    */
/* ------------------------------------------------------------------ */

/** Campo personalizado que el usuario guardó para los registros de una skill. */
export const CustomFieldDefSchema = z.object({
  id: IdSchema,
  label: z.string().trim().min(1).max(40),
  multiline: z.boolean(),
});
export type CustomFieldDef = z.infer<typeof CustomFieldDefSchema>;

/**
 * Estado por usuario de cada una de las 8 skills. Los textos fijos (nombre,
 * descripción, campos del diario) viven en código (domain/skills.ts) y la XP
 * se deriva de XPTransaction: aquí solo se guarda lo que el usuario personaliza.
 */
export const SkillStateSchema = z.object({
  id: SkillIdSchema,
  customFields: z.array(CustomFieldDefSchema).max(20),
  ...timestamps,
});
export type SkillState = z.infer<typeof SkillStateSchema>;

export const SubSkillSchema = z.object({
  id: IdSchema,
  skillId: SkillIdSchema,
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).optional(),
  /** Dominio de la subhabilidad (0 = sin entrenar … 4 = maestro). Sube invirtiendo Skill Points. */
  tier: z.number().int().min(0).max(4),
  origin: z.enum(['seed', 'user', 'system']),
  ...timestamps,
});
export type SubSkill = z.infer<typeof SubSkillSchema>;

/* ------------------------------------------------------------------ */
/* Goal                                                                */
/* ------------------------------------------------------------------ */

export const GoalPhaseSchema = z.object({
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400),
});

export const GoalSchema = z.object({
  id: IdSchema,
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000),
  skillIds: z.array(SkillIdSchema).min(1).max(8),
  subSkillIds: z.array(IdSchema).max(8),
  targetDate: LocalDateSchema.optional(),
  status: z.enum(['active', 'completed', 'archived']),
  origin: OriginSchema,
  plan: z
    .object({
      summary: z.string().trim().max(800),
      phases: z.array(GoalPhaseSchema).max(8),
    })
    .optional(),
  ...timestamps,
});
export type Goal = z.infer<typeof GoalSchema>;

/* ------------------------------------------------------------------ */
/* Quest                                                               */
/* ------------------------------------------------------------------ */

export const CriterionSchema = z.object({
  id: IdSchema,
  text: z.string().trim().min(3).max(200),
  /** Peso relativo dentro de la rúbrica (1–5). */
  weight: z.number().int().min(1).max(5),
  /** Un criterio obligatorio debe cumplirse por completo para aprobar. */
  required: z.boolean(),
});
export type Criterion = z.infer<typeof CriterionSchema>;

export const EvidenceRequirementSchema = z.object({
  id: IdSchema,
  kind: RequirementKindSchema,
  description: z.string().trim().min(3).max(200),
  /** Para evidencias de texto: longitud mínima. */
  minChars: z.number().int().min(0).max(5000).optional(),
});
export type EvidenceRequirement = z.infer<typeof EvidenceRequirementSchema>;

const QuestionBase = {
  id: IdSchema,
  prompt: z.string().trim().min(3).max(500),
  points: z.number().int().min(1).max(10),
};

export const MultipleChoiceQuestionSchema = z
  .object({
    ...QuestionBase,
    type: z.literal('multiple_choice'),
    options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
    correctIndex: z.number().int().min(0),
  })
  .refine((q) => q.correctIndex < q.options.length, 'La respuesta correcta no existe entre las opciones');

export const TrueFalseQuestionSchema = z.object({
  ...QuestionBase,
  type: z.literal('true_false'),
  correct: z.boolean(),
});

export const OpenQuestionSchema = z.object({
  ...QuestionBase,
  type: z.literal('open'),
  /** Puntos clave que una buena respuesta debe cubrir (para autoevaluar). */
  keyPoints: z.array(z.string().trim().min(2).max(200)).min(1).max(6),
});

export const QuestionSchema = z.discriminatedUnion('type', [
  MultipleChoiceQuestionSchema,
  TrueFalseQuestionSchema,
  OpenQuestionSchema,
]);
export type Question = z.infer<typeof QuestionSchema>;

export const AssessmentSchema = z.object({
  questions: z.array(QuestionSchema).min(1).max(30),
  /** Texto que aclara el origen del banco de preguntas (p. ej. «banco local»). */
  note: z.string().trim().max(300).optional(),
});
export type Assessment = z.infer<typeof AssessmentSchema>;

export const QuestSchema = z.object({
  id: IdSchema,
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().max(1500),
  objective: z.string().trim().min(3).max(300),
  skillId: SkillIdSchema,
  subSkillId: IdSchema.optional(),
  goalId: IdSchema.optional(),
  category: QuestCategorySchema,
  difficulty: RankSchema,
  estimatedMinutes: z.number().int().min(5).max(10080),
  deadline: LocalDateSchema.optional(),
  /** XP potencial: la calcula la app con la fórmula de progresión, nunca la IA. */
  xpReward: z.number().int().min(1).max(5000),
  evaluationMethod: EvaluationMethodSchema,
  criteria: z.array(CriterionSchema).min(1).max(10),
  evidenceRequirements: z.array(EvidenceRequirementSchema).max(6),
  assessment: AssessmentSchema.optional(),
  /** Puntaje mínimo (0–100) para aprobar la evaluación. */
  passThreshold: z.number().int().min(50).max(100),
  status: QuestStatusSchema,
  recurrence: RecurrenceSchema,
  /** Ciclo vigente de una misión recurrente (AAAA-MM-DD o AAAA-Www). */
  cycleKey: z.string().max(16).optional(),
  /** Si existe, esta misión es la prueba de ascenso a ese rango. */
  rankTrial: RankSchema.optional(),
  origin: OriginSchema,
  acceptedAt: IsoDateTimeSchema.optional(),
  startedAt: IsoDateTimeSchema.optional(),
  pausedAt: IsoDateTimeSchema.optional(),
  submittedAt: IsoDateTimeSchema.optional(),
  completedAt: IsoDateTimeSchema.optional(),
  rejectedAt: IsoDateTimeSchema.optional(),
  archivedAt: IsoDateTimeSchema.optional(),
  archivedFrom: QuestStatusSchema.optional(),
  rejectionReason: z.string().trim().max(300).optional(),
  ...timestamps,
});
export type Quest = z.infer<typeof QuestSchema>;

/* ------------------------------------------------------------------ */
/* Evidence                                                            */
/* ------------------------------------------------------------------ */

export const EvidenceSchema = z.object({
  id: IdSchema,
  /** Pertenece a una misión (entrega) o a un registro de diario (evidencia opcional). */
  questId: IdSchema.optional(),
  logId: IdSchema.optional(),
  cycleKey: z.string().max(16).optional(),
  requirementId: IdSchema.optional(),
  kind: EvidenceKindSchema,
  text: z.string().max(10000).optional(),
  url: SafeUrlSchema.optional(),
  imageDataUrl: ImageDataUrlSchema.optional(),
  /** Para kind = 'log': el registro de diario que sirve como evidencia. */
  linkedLogId: IdSchema.optional(),
  caption: z.string().trim().max(200).optional(),
  /** Huella del contenido: una misma evidencia no puede otorgar XP dos veces. */
  fingerprint: z.string().min(1).max(64),
  createdAt: IsoDateTimeSchema,
});
export type Evidence = z.infer<typeof EvidenceSchema>;

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

export const CRITERION_LEVELS = ['met', 'partial', 'not_met'] as const;
export const CriterionLevelSchema = z.enum(CRITERION_LEVELS);
export type CriterionLevel = z.infer<typeof CriterionLevelSchema>;

export const AnswerSchema = z.object({
  questionId: IdSchema,
  /** Índice (opción múltiple), booleano (V/F) o texto (abierta). */
  response: z.union([z.number().int(), z.boolean(), z.string().max(5000)]),
  earned: z.number().min(0),
  max: z.number().min(0),
  correct: z.boolean().optional(),
  /** Para abiertas: índices de los puntos clave que el jugador cubrió. */
  keyPointsCovered: z.array(z.number().int().min(0)).optional(),
});
export type Answer = z.infer<typeof AnswerSchema>;

export const EvaluationSchema = z.object({
  id: IdSchema,
  questId: IdSchema,
  cycleKey: z.string().max(16).optional(),
  /** self_rubric = rúbrica manual; auto = corrección automática de preguntas cerradas; ai_assisted = sugerencia de IA confirmada por el jugador. */
  evaluator: z.enum(['self_rubric', 'auto', 'ai_assisted']),
  criteriaResults: z.array(
    z.object({
      criterionId: IdSchema,
      level: CriterionLevelSchema,
      note: z.string().trim().max(500).optional(),
    }),
  ),
  answers: z.array(AnswerSchema),
  rubricScore: z.number().min(0).max(100),
  examScore: z.number().min(0).max(100).optional(),
  score: z.number().min(0).max(100),
  passed: z.boolean(),
  feedback: z.string().max(2000),
  xpGranted: z.number().int().min(0),
  /** Huellas de las evidencias evaluadas: para reintentar hace falta evidencia distinta. */
  evidenceFingerprints: z.array(z.string().min(1).max(64)).max(40).optional(),
  createdAt: IsoDateTimeSchema,
});
export type Evaluation = z.infer<typeof EvaluationSchema>;

/* ------------------------------------------------------------------ */
/* DailyLog                                                            */
/* ------------------------------------------------------------------ */

export const CustomFieldValueSchema = z.object({
  label: z.string().trim().min(1).max(40),
  value: z.string().max(2000),
});
export type CustomFieldValue = z.infer<typeof CustomFieldValueSchema>;

export const DailyLogSchema = z.object({
  id: IdSchema,
  skillId: SkillIdSchema,
  subSkillId: IdSchema.optional(),
  date: LocalDateSchema,
  activity: z.string().trim().min(2, 'Describe la actividad (mínimo 2 caracteres)').max(120),
  durationMin: z.number().int().min(0).max(1440).optional(),
  description: z.string().max(4000).optional(),
  learning: z.string().max(4000).optional(),
  reflection: z.string().max(4000).optional(),
  /** Campos guiados específicos de cada skill (ver domain/skills.ts). */
  fields: z.record(z.string(), z.string().max(4000)),
  customFields: z.array(CustomFieldValueSchema).max(12),
  questId: IdSchema.optional(),
  ...timestamps,
});
export type DailyLog = z.infer<typeof DailyLogSchema>;

/* ------------------------------------------------------------------ */
/* XPTransaction                                                       */
/* ------------------------------------------------------------------ */

export const XP_SOURCES = ['quest', 'daily_log'] as const;

export const XPTransactionSchema = z.object({
  id: IdSchema,
  /** Clave única de la recompensa: impide otorgar dos veces lo mismo. */
  dedupeKey: z.string().min(1).max(160),
  sourceType: z.enum(XP_SOURCES),
  sourceId: IdSchema,
  questId: IdSchema.optional(),
  logId: IdSchema.optional(),
  evaluationId: IdSchema.optional(),
  skillId: SkillIdSchema,
  subSkillId: IdSchema.optional(),
  amount: z.number().int().min(1).max(5000),
  reason: z.string().trim().min(3).max(300),
  createdAt: IsoDateTimeSchema,
});
export type XPTransaction = z.infer<typeof XPTransactionSchema>;

/* ------------------------------------------------------------------ */
/* Achievement (desbloqueos; las definiciones viven en código)         */
/* ------------------------------------------------------------------ */

export const AchievementUnlockSchema = z.object({
  id: z.string().min(1).max(64),
  unlockedAt: IsoDateTimeSchema,
});
export type AchievementUnlock = z.infer<typeof AchievementUnlockSchema>;

/* ------------------------------------------------------------------ */
/* SystemMessage                                                       */
/* ------------------------------------------------------------------ */

export const MESSAGE_KINDS = [
  'text',
  'notification',
  'goal_proposal',
  'weekly_report',
  'insights',
  'skill_gaps',
  'resources',
  'quest_suggestions',
  'goal_list',
  'help',
] as const;
export const MessageKindSchema = z.enum(MESSAGE_KINDS);
export type MessageKind = z.infer<typeof MessageKindSchema>;

export const SystemMessageSchema = z.object({
  id: IdSchema,
  role: z.enum(['system', 'user']),
  kind: MessageKindSchema,
  /** Encabezado tipo videojuego, p. ej. «QUEST GENERATED». */
  banner: z.string().trim().max(60).optional(),
  text: z.string().max(6000),
  /** Datos estructurados del mensaje. Se validan con el esquema de su tipo antes de usarse. */
  payload: z.unknown().optional(),
  /** Procedencia honesta: local = reglas locales, ai = proveedor de IA real, app = evento de la app. */
  source: z.enum(['local', 'ai', 'app', 'user']),
  providerLabel: z.string().max(80).optional(),
  createdAt: IsoDateTimeSchema,
});
export type SystemMessage = z.infer<typeof SystemMessageSchema>;

/* ------------------------------------------------------------------ */
/* UserSettings                                                        */
/* ------------------------------------------------------------------ */

export const PACES = ['relaxed', 'standard', 'demanding'] as const;
export const PaceSchema = z.enum(PACES);
export type Pace = z.infer<typeof PaceSchema>;

export const UserSettingsSchema = z.object({
  id: z.literal('settings'),
  particles: z.boolean(),
  motion: z.enum(['system', 'reduce', 'full']),
  textScale: z.enum(['normal', 'large', 'xl']),
  sound: z.object({
    enabled: z.boolean(),
    volume: z.number().min(0).max(1),
  }),
  progressionPace: PaceSchema,
  system: z.object({
    mode: z.enum(['local', 'remote']),
    /** URL del proxy propio que guarda la API key en el servidor. Nunca una key. */
    endpoint: z.string().trim().max(300).optional(),
    timeoutMs: z.number().int().min(2000).max(120000),
    autoWeeklyReport: z.boolean(),
  }),
  /** Semana (AAAA-Www) del último informe semanal generado automáticamente. */
  lastWeeklyReportWeek: z.string().max(10).optional(),
  /** Último momento en que el jugador abrió THE SYSTEM (para el aviso de no leídos). */
  systemSeenAt: IsoDateTimeSchema.optional(),
  ...timestamps,
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;
