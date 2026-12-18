/**
 * Proveedor local de THE SYSTEM: reglas deterministas, plantillas y bancos
 * verificados. Funciona sin conexión y nunca se presenta como IA.
 */
import type { DailyLog, SkillId, SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import type {
  AIProvider,
  ChatReply,
  DraftBatch,
  ExamProposal,
  ExamRequest,
  GoalPlan,
  JournalAnalysis,
  PlanRevision,
  ProviderInfo,
  ResourceList,
  ResourceRequest,
  SuggestRequest,
  SystemContext,
  WeeklyInsights,
  WeeklyStats,
} from './contract';
import { challengeDrafts } from './local/challenges';
import { BANKS_BY_ID, EXAM_BANKS, bankExamDraft, findBank, recallExamDraft } from './local/exams';
import { computeSkillGaps, starterDraft } from './local/gaps';
import { analyzeJournalsLocally } from './local/journal';
import { planFromText, revisePlanLocally } from './local/planner';
import { findResources } from './local/resources';
import { localWeeklyInsights } from './local/weekly';

export interface LocalDataSource {
  /** Registros recientes (los últimos ~60 días bastan). */
  logs(): Promise<DailyLog[]>;
  subSkills(): Promise<SubSkill[]>;
}

export const LOCAL_INFO: ProviderInfo = { kind: 'local', label: 'MODO LOCAL', ai: false };

export const LOCAL_CHAT_TEXT =
  'En modo local no converso libremente: no hay un proveedor de IA conectado y no voy a fingir que lo hay. Sí puedo convertir un objetivo en un plan (empieza con «Quiero…»), generar tu informe semanal, detectar skills descuidadas, analizar tus diarios, proponerte desafíos prácticos, crear exámenes de bancos verificados o de repaso de tus registros y recomendarte recursos.';

/** La skill menos entrenada según el contexto (para desafíos sin skill indicada). */
function weakestSkill(ctx: SystemContext): SkillId {
  const gap = computeSkillGaps(ctx, 1)[0];
  if (gap) return gap.skillId;
  return [...ctx.skills].sort((a, b) => a.level - b.level || a.xp14 - b.xp14)[0]?.id ?? 'strategy';
}

export class LocalProvider implements AIProvider {
  readonly info = LOCAL_INFO;
  private readonly data: LocalDataSource;

  constructor(data: LocalDataSource) {
    this.data = data;
  }

  async planGoal(request: { text: string }): Promise<GoalPlan> {
    return planFromText(request.text);
  }

  async revisePlan(request: { plan: GoalPlan; instruction: string }): Promise<PlanRevision> {
    return revisePlanLocally(request.plan, request.instruction);
  }

  async suggestQuests(request: SuggestRequest, ctx: SystemContext): Promise<DraftBatch> {
    if (request.focus === 'gaps') {
      const gaps = computeSkillGaps(ctx);
      if (!gaps.length) return { drafts: [], note: 'Tus skills están equilibradas: ninguna lleva 14 días sin actividad ni va muy por detrás del resto.' };
      return {
        drafts: gaps.map((g) => starterDraft(g.skillId)),
        note: 'Misiones breves para retomar las skills con menos actividad reciente (plantillas locales).',
      };
    }
    const skillId = request.skillId ?? weakestSkill(ctx);
    return {
      drafts: challengeDrafts(skillId),
      note: `Desafíos prácticos de ${SKILLS[skillId].name} (plantillas locales).${request.skillId ? '' : ' Elegí la skill con menos actividad reciente.'}`,
    };
  }

  async createExam(request: ExamRequest, ctx: SystemContext): Promise<ExamProposal> {
    const bank = request.bankId ? BANKS_BY_ID.get(request.bankId) : request.recall ? undefined : findBank(request.topic);
    if (bank) {
      return { draft: bankExamDraft(bank), verified: true, note: `Banco verificado «${bank.title}»: preguntas escritas y revisadas a mano, no generadas por IA.` };
    }
    const banks = EXAM_BANKS.map((b) => `«${b.title}»`).join(', ');
    const noBank = request.recall ? '' : `No tengo un banco verificado sobre «${request.topic}» y en modo local no invento preguntas. `;
    if (request.skillId) {
      const name = SKILLS[request.skillId].name;
      const draft = recallExamDraft(request.skillId, await this.data.logs(), ctx.today);
      if (draft) {
        return { draft, verified: false, note: `${noBank}Preparé un repaso de ${name} con tus propios registros: los puntos clave son tus aprendizajes.` };
      }
      return {
        verified: false,
        note: `${noBank}Para un repaso de ${name} necesito al menos 2 registros con un aprendizaje desarrollado (30 caracteres o más). Bancos verificados disponibles: ${banks}.`,
      };
    }
    return {
      verified: false,
      note: `${noBank || 'En modo local no invento preguntas. '}Bancos verificados disponibles: ${banks}. También puedo crear un repaso con tus registros: usa «Crear examen» y elige una skill.`,
    };
  }

  async recommendResources(request: ResourceRequest): Promise<ResourceList> {
    const resources = findResources(request);
    return {
      resources,
      note: resources.length
        ? 'Lista curada incluida en la app (no generada por IA). Los enlaces pueden cambiar: comprueba que sigan vigentes.'
        : 'No tengo recursos curados para ese tema. Prueba con una skill concreta o un tema más general.',
    };
  }

  async analyzeJournals(ctx: SystemContext): Promise<JournalAnalysis> {
    const [logs, subSkills] = await Promise.all([this.data.logs(), this.data.subSkills()]);
    return analyzeJournalsLocally({ logs, subSkills, today: ctx.today });
  }

  async weeklyInsights(stats: WeeklyStats): Promise<WeeklyInsights> {
    return localWeeklyInsights(stats);
  }

  async chat(): Promise<ChatReply> {
    return { kind: 'text', text: LOCAL_CHAT_TEXT };
  }
}
