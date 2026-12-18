/**
 * Contenido estructurado de los mensajes de THE SYSTEM. Se guarda en la base
 * de datos como `payload` y se vuelve a validar al leerlo: un mensaje dañado
 * se muestra como texto, nunca rompe el canal.
 */
import { z } from 'zod';
import { QuestDraftSchema } from '@/domain/questDraft';
import { SkillIdSchema, type SystemMessage } from '@/domain/schemas';
import { GoalPlanSchema, JournalAnalysisSchema, ResourceSchema, WeeklyInsightsSchema, WeeklyStatsSchema } from './contract';

export const ProposalOriginSchema = z.enum(['system_local', 'system_ai']);
export type ProposalOrigin = z.infer<typeof ProposalOriginSchema>;

export const GoalProposalPayloadSchema = z.object({
  plan: GoalPlanSchema,
  status: z.enum(['pending', 'accepted', 'dismissed', 'superseded']),
  origin: ProposalOriginSchema,
  goalId: z.string().optional(),
  questIds: z.array(z.string()).optional(),
  /** Propuesta anterior que este plan ajusta. */
  revisionOf: z.string().optional(),
});
export type GoalProposalPayload = z.infer<typeof GoalProposalPayloadSchema>;

export const QuestSuggestionsPayloadSchema = z.object({
  drafts: z.array(QuestDraftSchema).max(6),
  origin: ProposalOriginSchema,
  /** Examen con respuestas de un banco verificado de la app. */
  verified: z.boolean().optional(),
});
export type QuestSuggestionsPayload = z.infer<typeof QuestSuggestionsPayloadSchema>;

export const ResourcesPayloadSchema = z.object({ resources: z.array(ResourceSchema).max(12), origin: ProposalOriginSchema });
export type ResourcesPayload = z.infer<typeof ResourcesPayloadSchema>;

export const InsightsPayloadSchema = z.object({ analysis: JournalAnalysisSchema, origin: ProposalOriginSchema });
export type InsightsPayload = z.infer<typeof InsightsPayloadSchema>;

export const WeeklyReportPayloadSchema = z.object({ stats: WeeklyStatsSchema, insights: WeeklyInsightsSchema, origin: ProposalOriginSchema });
export type WeeklyReportPayload = z.infer<typeof WeeklyReportPayloadSchema>;

export const SkillGapSchema = z.object({
  skillId: SkillIdSchema,
  level: z.number(),
  xp14: z.number(),
  logs14: z.number(),
  daysSince: z.number().nullable(),
  reason: z.string().max(300),
});
export const SkillGapsPayloadSchema = z.object({
  gaps: z.array(SkillGapSchema).max(8),
  drafts: z.array(QuestDraftSchema).max(6),
  origin: ProposalOriginSchema,
});
export type SkillGapsPayload = z.infer<typeof SkillGapsPayloadSchema>;

export const HelpPayloadSchema = z.object({ mode: z.enum(['local', 'remote']) });
export type HelpPayload = z.infer<typeof HelpPayloadSchema>;

/** Lee el payload de un mensaje con su esquema; null si falta o está dañado. */
export function readPayload<T>(message: Pick<SystemMessage, 'payload'>, schema: z.ZodType<T>): T | null {
  const parsed = schema.safeParse(message.payload);
  return parsed.success ? parsed.data : null;
}
