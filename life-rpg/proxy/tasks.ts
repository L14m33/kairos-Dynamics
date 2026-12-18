/**
 * Tareas del protocolo `life-rpg.system/1` que el proxy entiende.
 *
 * Cada tarea declara cómo validar su `input` (lo que manda la app), qué
 * esquema debe cumplir el `result` (el MISMO esquema Zod con el que la app lo
 * vuelve a validar) y qué se le pide al modelo. Los esquemas se importan de la
 * app: si el contrato cambia, el proxy cambia con él.
 */
import { z } from 'zod';
import {
  ChatReplySchema,
  DraftBatchSchema,
  ExamProposalSchema,
  GoalPlanSchema,
  JournalAnalysisSchema,
  PlanRevisionSchema,
  ResourceListSchema,
  WeeklyInsightsSchema,
  WeeklyStatsSchema,
} from '@/system/contract';
import { SkillIdSchema } from '@/domain/schemas';

export type ModelTask =
  | 'plan_goal'
  | 'revise_plan'
  | 'suggest_quests'
  | 'create_exam'
  | 'recommend_resources'
  | 'analyze_journals'
  | 'weekly_insights'
  | 'chat';

export type ProxyTask = 'ping' | ModelTask;

export interface TaskSpec {
  /** Valida el `input` que envía la app. */
  input: z.ZodType;
  /** Esquema del `result`: se usa como salida estructurada y para validar la respuesta del modelo. */
  output: z.ZodType;
  /** Qué se le pide al modelo en esta tarea. */
  instruction: string;
}

const short = (max: number) => z.string().trim().max(max);

/** Un plan que genera el modelo nunca lleva `meta` (es interno del planificador local). */
const ModelPlanSchema = GoalPlanSchema.omit({ meta: true });

const ModelPlanRevisionSchema = PlanRevisionSchema.extend({ plan: ModelPlanSchema.optional() });

const ModelChatReplySchema = z.discriminatedUnion('kind', [
  ChatReplySchema.options[0],
  ChatReplySchema.options[1].extend({ plan: ModelPlanSchema }),
  ChatReplySchema.options[2],
  ChatReplySchema.options[3],
]);

export const TASKS: Record<ModelTask, TaskSpec> = {
  plan_goal: {
    input: z.object({ text: z.string().trim().min(3).max(2000) }),
    output: ModelPlanSchema,
    instruction:
      'Convierte el objetivo del jugador (input.text) en un plan: el objetivo con sus skills y subhabilidades, un resumen, fases en orden y entre 3 y 8 misiones repartidas por fases (phase = índice de la fase). Empieza por misiones pequeñas y alcanzables. Anota en assumptions lo que supusiste porque el jugador no lo dijo, y en notes los avisos importantes.',
  },
  revise_plan: {
    input: z.object({ plan: GoalPlanSchema, instruction: z.string().trim().min(1).max(1000) }),
    output: ModelPlanRevisionSchema,
    instruction:
      'Ajusta el plan propuesto (input.plan) según la instrucción del jugador (input.instruction). Si la entiendes, devuelve el plan completo ya modificado en plan, understood = true y en note qué cambiaste. Si no la entiendes o no se puede aplicar sin inventar, deja plan sin rellenar, understood = false y explica en note qué necesitas saber.',
  },
  suggest_quests: {
    input: z.object({
      focus: z.enum(['gaps', 'challenge', 'general']),
      skillId: SkillIdSchema.optional(),
      topic: short(200).optional(),
    }),
    output: DraftBatchSchema,
    instruction:
      'Propón entre 1 y 4 misiones. focus = "gaps": para las skills con menos actividad reciente (xp14 y logs14 bajos en el contexto). focus = "challenge": un desafío práctico algo por encima del nivel actual. focus = "general": lo que más ayude según objetivos y misiones abiertas. Si hay input.skillId o input.topic, céntrate en ellos. No repitas misiones que ya estén abiertas en el contexto. Explica en note por qué estas.',
  },
  create_exam: {
    input: z.object({
      topic: short(200),
      skillId: SkillIdSchema.optional(),
      bankId: short(80).optional(),
      recall: z.boolean().optional(),
    }),
    output: ExamProposalSchema,
    instruction:
      'Prepara una misión de examen (category "exam", evaluationMethod "exam") sobre input.topic con assessment.questions: mezcla opción múltiple, verdadero/falso y alguna pregunta abierta con keyPoints. Si input.recall es true, pregunta sobre lo que el jugador registró en sus diarios recientes de esa skill (recentLogs). Escribe solo preguntas cuya respuesta correcta conozcas con seguridad; si el tema es demasiado ambiguo o especializado para eso, no rellenes draft y explícalo en note. verified siempre es false: tus respuestas no están verificadas por la app.',
  },
  recommend_resources: {
    input: z.object({ skillId: SkillIdSchema.optional(), topic: short(200).optional() }),
    output: ResourceListSchema,
    instruction:
      'Recomienda entre 3 y 8 recursos para aprender sobre input.topic o la skill input.skillId (o, si no hay ninguno, para los objetivos activos). Incluye url solo si estás seguro de que es la dirección oficial y estable del recurso; si dudas, omítela y describe cómo encontrarlo. Indica free cuando lo sepas. Usa note para avisar de que conviene comprobar los enlaces.',
  },
  analyze_journals: {
    input: z.object({}),
    output: JournalAnalysisSchema,
    instruction:
      'Analiza los registros recientes del jugador (recentLogs y la actividad de skills del contexto). analyzed = número de registros que miraste. findings: observaciones concretas y prudentes (tone "positive", "neutral" o "attention"), sin diagnósticos médicos ni psicológicos. questions: preguntas útiles para el siguiente registro. drafts: como mucho 2 misiones que se sigan de lo observado. Si no hay registros, dilo en findings y no inventes.',
  },
  weekly_insights: {
    input: z.object({ stats: WeeklyStatsSchema }),
    output: WeeklyInsightsSchema,
    instruction:
      'Comenta el informe semanal ya calculado por la app (input.stats): highlights con lo más destacable y recommendations con próximos pasos concretos. Usa SOLO las cifras de input.stats; no calcules ni inventes otras. Si la semana es parcial (partial = true), tenlo en cuenta. Nunca regañes por descansar.',
  },
  chat: {
    input: z.object({
      text: z.string().trim().min(1).max(2000),
      history: z.array(z.object({ role: z.enum(['user', 'system']), text: z.string().max(4000) })).max(12),
    }),
    output: ModelChatReplySchema,
    instruction:
      'Responde al mensaje del jugador (input.text) teniendo en cuenta la conversación reciente (input.history, donde "system" eres tú). Elige kind: "text" para responder sin más; "goal_proposal" si el jugador describe un objetivo nuevo y conviene proponer un plan; "quest_suggestions" si pide misiones; "resources" si pide recursos. En text resume la respuesta en pocas frases.',
  },
};

export const MODEL_TASKS = Object.keys(TASKS) as ModelTask[];

export function isProxyTask(value: unknown): value is ProxyTask {
  return value === 'ping' || (typeof value === 'string' && Object.hasOwn(TASKS, value));
}
