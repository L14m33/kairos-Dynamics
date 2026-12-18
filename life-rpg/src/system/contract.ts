/**
 * Contrato de THE SYSTEM.
 *
 * Define la interfaz AIProvider y los esquemas que validan TODAS sus
 * respuestas. El proveedor local (reglas deterministas) y el remoto (un proxy
 * propio que habla con un modelo de IA) cumplen la misma interfaz, así que la
 * app no depende de ningún proveedor concreto.
 *
 * Regla de oro: nada que venga de un proveedor se convierte en objetivo,
 * misión o progreso sin pasar antes por estos esquemas y por las reglas de
 * diseño de misiones de la app. La XP nunca la decide el proveedor.
 */
import { z } from 'zod';
import { QuestDraftSchema, type QuestDraft } from '@/domain/questDraft';
import {
  QuestCategorySchema,
  QuestStatusSchema,
  RankSchema,
  SafeUrlSchema,
  SkillIdSchema,
  type Pace,
  type QuestCategory,
  type QuestStatus,
  type Rank,
  type SkillId,
} from '@/domain/schemas';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/* ------------------------------------------------------------------ */
/* Planes de objetivo                                                  */
/* ------------------------------------------------------------------ */

export const PlanQuestSchema = QuestDraftSchema.extend({
  /** Fase del plan (índice en `phases`). Las fases 0 y 1 se activan al aceptar el plan. */
  phase: z.number().int().min(0).max(7).optional(),
  /** Identificador estable dentro de una plantilla local (permite quitar o rehacer misiones). */
  key: z.string().trim().max(40).optional(),
});
export type PlanQuest = z.infer<typeof PlanQuestSchema>;

export const PlanMetaSchema = z.object({
  template: z.string().max(40),
  params: z.record(z.string(), z.union([z.string().max(300), z.number()])),
});
export type PlanMeta = z.infer<typeof PlanMetaSchema>;

export const GoalPlanSchema = z.object({
  goal: z.object({
    title: text(3, 120),
    description: z.string().trim().max(1000),
    skillIds: z.array(SkillIdSchema).min(1).max(8),
    /** Subhabilidades que el plan entrena; se crean al aceptar si no existen. */
    subSkills: z.array(z.object({ skillId: SkillIdSchema, name: text(2, 40) })).max(8),
    /** Días hasta la fecha objetivo sugerida (referencia, nunca penalización). */
    targetDays: z.number().int().min(7).max(730).optional(),
  }),
  summary: z.string().trim().max(800),
  phases: z.array(z.object({ title: text(2, 80), description: z.string().trim().max(400) })).max(8),
  quests: z.array(PlanQuestSchema).min(1).max(12),
  /** Lo que el planificador supuso porque el jugador no lo dijo. */
  assumptions: z.array(text(3, 300)).max(6),
  /** Avisos importantes (seguridad, límites del modo local…). */
  notes: z.array(text(3, 400)).max(6),
  /** Solo planes locales: parámetros entendidos, para poder rehacer el plan al ajustarlo. */
  meta: PlanMetaSchema.optional(),
});
export type GoalPlan = z.infer<typeof GoalPlanSchema>;

export const PlanRevisionSchema = z.object({
  plan: GoalPlanSchema.optional(),
  understood: z.boolean(),
  note: z.string().trim().max(800),
});
export type PlanRevision = z.infer<typeof PlanRevisionSchema>;

/* ------------------------------------------------------------------ */
/* Sugerencias, exámenes, recursos y análisis                          */
/* ------------------------------------------------------------------ */

export const DraftBatchSchema = z.object({
  drafts: z.array(QuestDraftSchema).max(6),
  note: z.string().trim().max(600),
});
export type DraftBatch = z.infer<typeof DraftBatchSchema>;

export const ExamProposalSchema = z.object({
  draft: QuestDraftSchema.optional(),
  /** true solo si las respuestas vienen de un banco verificado de la app (nunca de un modelo). */
  verified: z.boolean(),
  note: z.string().trim().max(600),
});
export type ExamProposal = z.infer<typeof ExamProposalSchema>;

export const RESOURCE_KINDS = ['curso', 'libro', 'herramienta', 'guia', 'video', 'comunidad', 'practica'] as const;
export const ResourceSchema = z.object({
  title: text(2, 120),
  url: SafeUrlSchema.optional(),
  description: text(3, 300),
  kind: z.enum(RESOURCE_KINDS),
  skillId: SkillIdSchema.optional(),
  free: z.boolean().optional(),
});
export type Resource = z.infer<typeof ResourceSchema>;

export const ResourceListSchema = z.object({
  resources: z.array(ResourceSchema).max(12),
  note: z.string().trim().max(600),
});
export type ResourceList = z.infer<typeof ResourceListSchema>;

export const FindingToneSchema = z.enum(['positive', 'neutral', 'attention']);
export const JournalAnalysisSchema = z.object({
  analyzed: z.number().int().min(0).max(1_000_000),
  findings: z.array(z.object({ skillId: SkillIdSchema.optional(), tone: FindingToneSchema, text: text(3, 400) })).max(20),
  questions: z.array(text(3, 300)).max(6),
  drafts: z.array(QuestDraftSchema).max(4),
});
export type JournalAnalysis = z.infer<typeof JournalAnalysisSchema>;

export const WeeklyInsightsSchema = z.object({
  highlights: z.array(text(3, 300)).max(6),
  recommendations: z.array(text(3, 300)).max(6),
});
export type WeeklyInsights = z.infer<typeof WeeklyInsightsSchema>;

/** Respuesta libre del canal (solo proveedores remotos; el modo local no conversa libremente). */
export const ChatReplySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: text(1, 4000) }),
  z.object({ kind: z.literal('goal_proposal'), text: text(1, 2000), plan: GoalPlanSchema }),
  z.object({ kind: z.literal('quest_suggestions'), text: text(1, 2000), drafts: z.array(QuestDraftSchema).min(1).max(6) }),
  z.object({ kind: z.literal('resources'), text: text(1, 2000), resources: z.array(ResourceSchema).min(1).max(12) }),
]);
export type ChatReply = z.infer<typeof ChatReplySchema>;

/* ------------------------------------------------------------------ */
/* Informe semanal (los datos SIEMPRE se calculan en la app)          */
/* ------------------------------------------------------------------ */

const SkillXpSchema = z.object(
  Object.fromEntries(SkillIdSchema.options.map((id) => [id, z.number().int().min(0)])) as Record<SkillId, z.ZodNumber>,
);

export const WeeklyStatsSchema = z.object({
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** La semana aún no terminó. */
  partial: z.boolean(),
  xpTotal: z.number().int().min(0),
  xpBySkill: SkillXpSchema,
  logs: z.number().int().min(0),
  activeDays: z.number().int().min(0).max(7),
  questsCompleted: z.array(z.object({ title: z.string().max(120), skillId: SkillIdSchema, xp: z.number().int().min(0) })).max(50),
  evaluations: z.object({ passed: z.number().int().min(0), failed: z.number().int().min(0) }),
  achievements: z.array(z.string().max(80)).max(30),
  topSkill: SkillIdSchema.optional(),
  neglected: z.array(SkillIdSchema).max(8),
  learnings: z.array(z.object({ skillId: SkillIdSchema, text: z.string().max(240) })).max(5),
  reflectionRatio: z.number().min(0).max(1).optional(),
  previous: z.object({ xpTotal: z.number().int().min(0), logs: z.number().int().min(0), activeDays: z.number().int().min(0).max(7) }).nullable(),
});
export type WeeklyStats = z.infer<typeof WeeklyStatsSchema>;

/* ------------------------------------------------------------------ */
/* Contexto que recibe un proveedor                                    */
/* ------------------------------------------------------------------ */

/**
 * Resumen del jugador para los proveedores. Es deliberadamente acotado: con un
 * proveedor remoto viaja a TU proxy, así que no incluye evidencias, imágenes
 * ni el texto completo de los diarios.
 */
export interface SystemContext {
  today: string;
  player: { name: string; level: number; rank: Rank; totalXp: number };
  pace: Pace;
  skills: Array<{ id: SkillId; level: number; xp: number; xp14: number; logs14: number; lastLogDate?: string; subSkills: string[] }>;
  goals: Array<{ title: string; skillIds: SkillId[]; status: 'active' | 'completed' | 'archived' }>;
  quests: Array<{ title: string; skillId: SkillId; category: QuestCategory; difficulty: Rank; status: QuestStatus }>;
  recentLogs: Array<{ skillId: SkillId; date: string; activity: string; learning?: string }>;
}

/** Esquema del contexto (lo usa el proxy de referencia y las pruebas). */
export const SystemContextSchema = z.object({
  today: z.string(),
  player: z.object({ name: z.string(), level: z.number(), rank: RankSchema, totalXp: z.number() }),
  pace: z.string(),
  skills: z.array(
    z.object({
      id: SkillIdSchema,
      level: z.number(),
      xp: z.number(),
      xp14: z.number(),
      logs14: z.number(),
      lastLogDate: z.string().optional(),
      subSkills: z.array(z.string()),
    }),
  ),
  goals: z.array(z.object({ title: z.string(), skillIds: z.array(SkillIdSchema), status: z.string() })),
  quests: z.array(z.object({ title: z.string(), skillId: SkillIdSchema, category: QuestCategorySchema, difficulty: RankSchema, status: QuestStatusSchema })),
  recentLogs: z.array(z.object({ skillId: SkillIdSchema, date: z.string(), activity: z.string(), learning: z.string().optional() })),
});

/* ------------------------------------------------------------------ */
/* La interfaz                                                         */
/* ------------------------------------------------------------------ */

export interface ProviderInfo {
  kind: 'local' | 'remote';
  /** Texto visible: de dónde viene la respuesta. */
  label: string;
  /** true solo si detrás hay un modelo de IA real. */
  ai: boolean;
}

export interface SuggestRequest {
  focus: 'gaps' | 'challenge' | 'general';
  skillId?: SkillId;
  topic?: string;
}

export interface ExamRequest {
  topic: string;
  skillId?: SkillId;
  /** Banco local concreto (solo modo local). */
  bankId?: string;
  /** Repaso con los registros del propio jugador en `skillId`. */
  recall?: boolean;
}

export interface ResourceRequest {
  skillId?: SkillId;
  topic?: string;
}

export interface ChatRequest {
  text: string;
  history: Array<{ role: 'user' | 'system'; text: string }>;
}

/** Servicio de THE SYSTEM. Implementado por LocalProvider y RemoteProvider. */
export interface AIProvider {
  readonly info: ProviderInfo;
  /** Convierte un objetivo escrito por el jugador en un plan con misiones. */
  planGoal(request: { text: string }, ctx: SystemContext): Promise<GoalPlan>;
  /** Ajusta un plan propuesto según una instrucción del jugador. */
  revisePlan(request: { plan: GoalPlan; instruction: string }, ctx: SystemContext): Promise<PlanRevision>;
  /** Propone misiones: para skills descuidadas, desafíos prácticos o en general. */
  suggestQuests(request: SuggestRequest, ctx: SystemContext): Promise<DraftBatch>;
  /** Prepara una misión de examen sobre un tema. */
  createExam(request: ExamRequest, ctx: SystemContext): Promise<ExamProposal>;
  /** Recursos para aprender. */
  recommendResources(request: ResourceRequest, ctx: SystemContext): Promise<ResourceList>;
  /** Analiza los diarios del jugador. */
  analyzeJournals(ctx: SystemContext): Promise<JournalAnalysis>;
  /** Comenta un informe semanal ya calculado por la app. */
  weeklyInsights(stats: WeeklyStats, ctx: SystemContext): Promise<WeeklyInsights>;
  /** Conversación libre. */
  chat(request: ChatRequest, ctx: SystemContext): Promise<ChatReply>;
}

export type ProviderErrorReason = 'not_configured' | 'network' | 'timeout' | 'http' | 'invalid_response' | 'refused';

/** Fallo de un proveedor. THE SYSTEM responde entonces en modo local y lo dice. */
export class ProviderError extends Error {
  readonly reason: ProviderErrorReason;

  constructor(message: string, reason: ProviderErrorReason) {
    super(message);
    this.name = 'ProviderError';
    this.reason = reason;
  }
}

export type { QuestDraft };
