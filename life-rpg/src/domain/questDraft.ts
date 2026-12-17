/**
 * Borrador de misión: el formato común de las propuestas de THE SYSTEM
 * (reglas locales o IA), las plantillas y las sugerencias de los análisis.
 *
 * Toda propuesta —sobre todo si viene de un proveedor de IA— se valida con
 * este esquema ANTES de convertirse en misión. La XP nunca viene en el
 * borrador: la calcula la app con la fórmula de progresión.
 */
import { z } from 'zod';
import {
  EvaluationMethodSchema,
  QuestCategorySchema,
  RankSchema,
  RecurrenceSchema,
  RequirementKindSchema,
  SkillIdSchema,
} from './schemas';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

const DraftQuestionBase = { prompt: text(3, 500), points: z.number().int().min(1).max(10) };

export const DraftQuestionSchema = z.discriminatedUnion('type', [
  z
    .object({
      ...DraftQuestionBase,
      type: z.literal('multiple_choice'),
      options: z.array(text(1, 200)).min(2).max(6),
      correctIndex: z.number().int().min(0),
    })
    .refine((q) => q.correctIndex < q.options.length, 'La respuesta correcta no existe entre las opciones'),
  z.object({ ...DraftQuestionBase, type: z.literal('true_false'), correct: z.boolean() }),
  z.object({ ...DraftQuestionBase, type: z.literal('open'), keyPoints: z.array(text(2, 200)).min(1).max(6) }),
]);
export type DraftQuestion = z.infer<typeof DraftQuestionSchema>;

export const DraftCriterionSchema = z.object({
  text: text(3, 200),
  weight: z.number().int().min(1).max(5),
  required: z.boolean(),
});

export const DraftEvidenceSchema = z.object({
  kind: RequirementKindSchema,
  description: text(3, 200),
  minChars: z.number().int().min(0).max(5000).optional(),
});

export const QuestDraftSchema = z.object({
  title: text(3, 100),
  description: z.string().trim().max(1500),
  objective: text(3, 300),
  skillId: SkillIdSchema,
  /** Nombre de la subhabilidad; si no existe se crea al aceptar la misión. */
  subSkillName: text(2, 40).optional(),
  category: QuestCategorySchema,
  difficulty: RankSchema,
  estimatedMinutes: z.number().int().min(5).max(10080),
  /** Días hasta la fecha límite, contados desde que se crea la misión. */
  deadlineDays: z.number().int().min(1).max(365).optional(),
  evaluationMethod: EvaluationMethodSchema,
  criteria: z.array(DraftCriterionSchema).min(1).max(10),
  evidenceRequirements: z.array(DraftEvidenceSchema).max(6),
  assessment: z
    .object({
      questions: z.array(DraftQuestionSchema).min(1).max(30),
      note: z.string().trim().max(300).optional(),
    })
    .optional(),
  passThreshold: z.number().int().min(50).max(100).optional(),
  recurrence: RecurrenceSchema.optional(),
});
export type QuestDraft = z.infer<typeof QuestDraftSchema>;
