/**
 * THE SYSTEM: orquesta el canal de mensajes.
 *
 * 1. Entiende la petición con reglas locales (intención y parámetros).
 * 2. Los datos (informe semanal, skills descuidadas, objetivos) SIEMPRE los
 *    calcula la app. Lo generativo (planes, misiones, exámenes, recursos,
 *    comentarios) lo resuelve el proveedor activo: local o remoto.
 * 3. Todo lo que propone un proveedor se valida con esquemas y con las reglas
 *    de diseño de misiones antes de mostrarse o convertirse en progreso.
 * 4. Si el proveedor remoto falla, THE SYSTEM responde en modo local y lo dice.
 */
import { db } from '@/db/db';
import type { SkillId, SystemMessage } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addDays, formatShortDate, isoToLocalDateKey, isoWeekKey, toLocalDateKey, weekKeyStart } from '@/lib/dates';
import { UserFacingError, errorMessage } from '@/lib/errors';
import { truncate } from '@/lib/text';
import {
  ProviderError,
  type AIProvider,
  type GoalPlan,
  type ProviderInfo,
  type SystemContext,
} from '@/system/contract';
import { buildSystemContext } from '@/system/context';
import { LOCAL_INFO } from '@/system/localProvider';
import { computeSkillGaps } from '@/system/local/gaps';
import { understand, type Intent } from '@/system/local/understand';
import { computeWeeklyStats, localWeeklyInsights, type WeeklyData } from '@/system/local/weekly';
import {
  GoalProposalPayloadSchema,
  readPayload,
  type GoalProposalPayload,
  type ProposalOrigin,
} from '@/system/payloads';
import { resolveProviders } from '@/system/provider';
import { RemoteProvider } from '@/system/remoteProvider';
import { sanitizeDrafts, sanitizePlan } from '@/system/validate';
import type { RewardEvent } from './events';
import { createGoal } from './goalService';
import { postMessage, type NewMessage } from './messageService';
import { createQuestFromDraft } from './questService';
import { updateSettings } from './settingsService';
import { findOrCreateSubSkill } from './subSkillService';

export type SystemAction =
  | { type: 'weekly_report' }
  | { type: 'skill_gaps' }
  | { type: 'journal_analysis' }
  | { type: 'challenge'; skillId?: SkillId }
  | { type: 'exam'; topic: string; skillId?: SkillId; bankId?: string; recall?: boolean }
  | { type: 'resources'; skillId?: SkillId; topic?: string }
  | { type: 'goals_list' }
  | { type: 'help' };

export const MAX_SYSTEM_INPUT = 2000;

/* ------------------------------------------------------------------ */
/* Proveedor con respaldo local                                        */
/* ------------------------------------------------------------------ */

interface Outcome<T> {
  value: T;
  info: ProviderInfo;
  /** Motivo por el que se respondió en modo local en lugar del remoto. */
  fallback?: string;
}

async function run<T>(fn: (provider: AIProvider, ctx: SystemContext) => Promise<T>): Promise<Outcome<T>> {
  const [ctx, providers] = await Promise.all([buildSystemContext(), resolveProviders()]);
  if (providers.configError) {
    return { value: await fn(providers.local, ctx), info: providers.local.info, fallback: `la configuración no es válida (${providers.configError})` };
  }
  if (providers.primary === providers.local) return { value: await fn(providers.local, ctx), info: providers.local.info };
  try {
    return { value: await fn(providers.primary, ctx), info: providers.primary.info };
  } catch (e) {
    if (!(e instanceof ProviderError)) throw e;
    return { value: await fn(providers.local, ctx), info: providers.local.info, fallback: truncate(e.message, 220) };
  }
}

const originOf = (info: ProviderInfo): ProposalOrigin => (info.ai ? 'system_ai' : 'system_local');

export function fallbackNotice(reason: string): string {
  return `[ MODO LOCAL ] No se pudo usar el proveedor remoto: ${reason}. Esta respuesta se generó con reglas locales, sin IA.`;
}

type Reply = Omit<NewMessage, 'role' | 'source' | 'providerLabel'>;

/** Publica una respuesta de THE SYSTEM indicando siempre de dónde viene. */
function reply(info: ProviderInfo, message: Reply, fallback?: string): Promise<SystemMessage> {
  const text = fallback ? `${fallbackNotice(fallback)}\n\n${message.text}` : message.text;
  return postMessage({ ...message, text: truncate(text, 6000), role: 'system', source: info.ai ? 'ai' : 'local', providerLabel: info.label });
}

const rejectedLine = (n: number) => (n > 0 ? `\nDescarté ${n === 1 ? 'una propuesta que no cumplía' : `${n} propuestas que no cumplían`} las reglas de evidencia de la app.` : '');

/* ------------------------------------------------------------------ */
/* Entrada del jugador                                                 */
/* ------------------------------------------------------------------ */

async function latestPendingProposal(): Promise<{ message: SystemMessage; payload: GoalProposalPayload } | null> {
  const proposals = await db.systemMessages.where('kind').equals('goal_proposal').toArray();
  proposals.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const message of proposals) {
    const payload = readPayload(message, GoalProposalPayloadSchema);
    if (payload?.status === 'pending') return { message, payload };
  }
  return null;
}

/** Mensaje escrito por el jugador en el canal. */
export async function sendSystemMessage(raw: string): Promise<void> {
  const text = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_SYSTEM_INPUT);
  if (!text) return;
  await postMessage({ role: 'user', kind: 'text', text, source: 'user' });
  try {
    const pending = await latestPendingProposal();
    const intent = understand(text, { pendingPlan: !!pending, pendingTemplate: pending?.payload.plan.meta?.template });
    await handleIntent(intent, text, pending);
  } catch (e) {
    await reportFailure(e);
  }
}

/** Acceso rápido del canal: se registra como si el jugador lo hubiera pedido. */
export async function runSystemAction(action: SystemAction, label: string): Promise<void> {
  await postMessage({ role: 'user', kind: 'text', text: truncate(label, 200), source: 'user' });
  try {
    await handleAction(action);
  } catch (e) {
    await reportFailure(e);
  }
}

async function reportFailure(e: unknown): Promise<void> {
  await postMessage({
    role: 'system',
    kind: 'text',
    text: `No pude completar la petición: ${truncate(errorMessage(e), 300)}. Inténtalo de nuevo; si persiste, revisa la configuración de THE SYSTEM en tu perfil.`,
    source: 'app',
  });
}

async function handleIntent(intent: Intent, text: string, pending: Awaited<ReturnType<typeof latestPendingProposal>>): Promise<void> {
  switch (intent.type) {
    case 'greeting':
      return greet();
    case 'help':
      return handleAction({ type: 'help' });
    case 'weekly_report':
      return handleAction({ type: 'weekly_report' });
    case 'skill_gaps':
      return handleAction({ type: 'skill_gaps' });
    case 'journal_analysis':
      return handleAction({ type: 'journal_analysis' });
    case 'goals_list':
      return handleAction({ type: 'goals_list' });
    case 'resources':
      return handleAction({ type: 'resources', skillId: intent.skillId, topic: intent.topic });
    case 'exam':
      return handleAction({ type: 'exam', topic: intent.topic, skillId: intent.skillId });
    case 'challenge':
      return handleAction({ type: 'challenge', skillId: intent.skillId });
    case 'revise':
      if (pending) return reviseProposal(pending, text);
      return proposeGoal(text);
    case 'goal':
      return proposeGoal(text);
    case 'unknown':
      return converse(text);
  }
}

async function handleAction(action: SystemAction): Promise<void> {
  switch (action.type) {
    case 'help':
      return help();
    case 'weekly_report':
      await generateWeeklyReport();
      return;
    case 'skill_gaps':
      return skillGaps();
    case 'journal_analysis':
      return journalAnalysis();
    case 'goals_list':
      await postMessage({ role: 'system', kind: 'goal_list', text: 'Tus objetivos y su progreso.', source: 'app' });
      return;
    case 'resources':
      return resources(action.skillId, action.topic);
    case 'exam':
      return exam(action);
    case 'challenge':
      return challenge(action.skillId);
  }
}

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

async function currentMode(): Promise<'local' | 'remote'> {
  const providers = await resolveProviders();
  return providers.primary === providers.local ? 'local' : 'remote';
}

async function greet(): Promise<void> {
  const [player, mode] = await Promise.all([db.players.get('player'), currentMode()]);
  await reply(LOCAL_INFO, {
    kind: 'text',
    banner: 'SYSTEM ONLINE',
    text: `Saludos, ${player?.name ?? 'jugador'}. THE SYSTEM está en línea${mode === 'local' ? ' en modo local' : ''}. Dime un objetivo («Quiero…») o usa los accesos rápidos.`,
  });
}

async function help(): Promise<void> {
  const mode = await currentMode();
  await reply(LOCAL_INFO, {
    kind: 'help',
    text:
      mode === 'local'
        ? 'THE SYSTEM funciona en modo local: reglas deterministas, plantillas y bancos verificados, sin IA. Estas son las funciones disponibles.'
        : 'Hay un proveedor de IA conectado a través de tu proxy. Sus propuestas se validan antes de usarse y, si falla, THE SYSTEM responde en modo local.',
    payload: { mode },
  });
}

async function proposeGoal(text: string): Promise<void> {
  const outcome = await run(async (provider, ctx) => {
    const clean = sanitizePlan(await provider.planGoal({ text }, ctx));
    if (!clean.plan) throw new ProviderError(`el plan no superó la validación (${clean.error})`, 'invalid_response');
    return { plan: clean.plan, rejected: clean.rejected };
  });
  const { plan, rejected } = outcome.value;
  await postProposal(plan, outcome, 'NEW OBJECTIVE DETECTED', `Objetivo detectado: «${plan.goal.title}».\n${plan.summary}${rejectedLine(rejected)}`);
}

async function postProposal(plan: GoalPlan, outcome: Pick<Outcome<unknown>, 'info' | 'fallback'>, banner: string, text: string, revisionOf?: string) {
  const payload: GoalProposalPayload = { plan, status: 'pending', origin: originOf(outcome.info), revisionOf };
  return reply(outcome.info, { kind: 'goal_proposal', banner, text, payload }, outcome.fallback);
}

async function reviseProposal(pending: { message: SystemMessage; payload: GoalProposalPayload }, instruction: string): Promise<void> {
  const outcome = await run(async (provider, ctx) => {
    const revision = await provider.revisePlan({ plan: pending.payload.plan, instruction }, ctx);
    if (!revision.plan) return { ...revision, rejected: 0 };
    const clean = sanitizePlan(revision.plan);
    if (!clean.plan) throw new ProviderError(`el plan ajustado no superó la validación (${clean.error})`, 'invalid_response');
    return { ...revision, plan: clean.plan, rejected: clean.rejected };
  });
  const revision = outcome.value;
  if (!revision.understood || !revision.plan) {
    await reply(outcome.info, { kind: 'text', text: revision.note }, outcome.fallback);
    return;
  }
  await db.systemMessages.update(pending.message.id, { payload: { ...pending.payload, status: 'superseded' } satisfies GoalProposalPayload });
  await postProposal(revision.plan, outcome, 'PLAN UPDATED', `${revision.note}\n${revision.plan.summary}${rejectedLine(revision.rejected)}`, pending.message.id);
}

async function converse(text: string): Promise<void> {
  const history = (await db.systemMessages.orderBy('createdAt').reverse().limit(12).toArray())
    .reverse()
    .filter((m) => m.kind === 'text' || m.kind === 'notification')
    .map((m) => ({ role: m.role, text: truncate(m.text, 500) }));
  const outcome = await run((provider, ctx) => provider.chat({ text, history }, ctx));
  const answer = outcome.value;
  switch (answer.kind) {
    case 'text':
      await reply(outcome.info, { kind: 'text', text: answer.text }, outcome.fallback);
      return;
    case 'goal_proposal': {
      const clean = sanitizePlan(answer.plan);
      if (!clean.plan) {
        await reply(outcome.info, { kind: 'text', text: `${answer.text}\n\nEl plan propuesto no superó la validación de la app (${clean.error}), así que no lo muestro.` }, outcome.fallback);
        return;
      }
      await postProposal(clean.plan, outcome, 'NEW OBJECTIVE DETECTED', `${answer.text}${rejectedLine(clean.rejected)}`);
      return;
    }
    case 'quest_suggestions': {
      const { drafts, rejected } = sanitizeDrafts(answer.drafts);
      await reply(
        outcome.info,
        drafts.length
          ? { kind: 'quest_suggestions', banner: 'QUEST SUGGESTIONS', text: `${answer.text}${rejectedLine(rejected)}`, payload: { drafts, origin: originOf(outcome.info) } }
          : { kind: 'text', text: `${answer.text}${rejectedLine(rejected)}` },
        outcome.fallback,
      );
      return;
    }
    case 'resources':
      await reply(outcome.info, { kind: 'resources', banner: 'RESOURCES', text: answer.text, payload: { resources: answer.resources, origin: originOf(outcome.info) } }, outcome.fallback);
      return;
  }
}

async function skillGaps(): Promise<void> {
  // Los datos los calcula la app; el proveedor solo propone misiones para retomarlas.
  const ctx = await buildSystemContext();
  const gaps = computeSkillGaps(ctx);
  if (!gaps.length) {
    await reply(LOCAL_INFO, {
      kind: 'text',
      banner: 'ANALYSIS COMPLETE',
      text: 'Tus skills están equilibradas: ninguna lleva 14 días sin actividad ni va muy por detrás del resto. Sigue así.',
    });
    return;
  }
  const outcome = await run((provider, c) => provider.suggestQuests({ focus: 'gaps' }, c));
  const { drafts, rejected } = sanitizeDrafts(outcome.value.drafts);
  await reply(
    outcome.info,
    {
      kind: 'skill_gaps',
      banner: 'SKILL GAPS DETECTED',
      text: `Detecté ${gaps.length === 1 ? 'una skill' : `${gaps.length} skills`} con poca actividad: ${gaps.map((g) => SKILLS[g.skillId].name).join(', ')}. Descansar no te quita progreso; aquí tienes misiones breves para retomarlas.${rejectedLine(rejected)}`,
      payload: { gaps, drafts, origin: originOf(outcome.info) },
    },
    outcome.fallback,
  );
}

async function journalAnalysis(): Promise<void> {
  const outcome = await run((provider, ctx) => provider.analyzeJournals(ctx));
  const { drafts, rejected } = sanitizeDrafts(outcome.value.drafts);
  const analysis = { ...outcome.value, drafts };
  await reply(
    outcome.info,
    {
      kind: 'insights',
      banner: 'ANALYSIS COMPLETE',
      text: analysis.analyzed
        ? `Analicé ${analysis.analyzed} ${analysis.analyzed === 1 ? 'registro' : 'registros'} de los últimos 30 días.${rejectedLine(rejected)}`
        : 'No hay registros recientes que analizar.',
      payload: { analysis, origin: originOf(outcome.info) },
    },
    outcome.fallback,
  );
}

async function resources(skillId?: SkillId, topic?: string): Promise<void> {
  const outcome = await run((provider, ctx) => provider.recommendResources({ skillId, topic }, ctx));
  const list = outcome.value;
  await reply(
    outcome.info,
    list.resources.length
      ? { kind: 'resources', banner: 'RESOURCES', text: list.note, payload: { resources: list.resources, origin: originOf(outcome.info) } }
      : { kind: 'text', text: list.note },
    outcome.fallback,
  );
}

async function exam(action: Extract<SystemAction, { type: 'exam' }>): Promise<void> {
  const outcome = await run((provider, ctx) => provider.createExam({ topic: action.topic, skillId: action.skillId, bankId: action.bankId, recall: action.recall }, ctx));
  const proposal = outcome.value;
  const { drafts, rejected } = sanitizeDrafts(proposal.draft ? [proposal.draft] : []);
  if (!drafts.length) {
    await reply(outcome.info, { kind: 'text', text: `${proposal.note}${rejectedLine(rejected)}` }, outcome.fallback);
    return;
  }
  const verified = proposal.verified && !outcome.info.ai;
  await reply(
    outcome.info,
    {
      kind: 'quest_suggestions',
      banner: 'EXAM READY',
      text: `${proposal.note}${outcome.info.ai ? '\nGenerado por IA: revisa las preguntas y sus respuestas antes de aceptarlo.' : ''}`,
      payload: { drafts, origin: originOf(outcome.info), verified },
    },
    outcome.fallback,
  );
}

async function challenge(skillId?: SkillId): Promise<void> {
  const outcome = await run((provider, ctx) => provider.suggestQuests({ focus: 'challenge', skillId }, ctx));
  const { drafts, rejected } = sanitizeDrafts(outcome.value.drafts);
  await reply(
    outcome.info,
    drafts.length
      ? { kind: 'quest_suggestions', banner: 'CHALLENGE READY', text: `${outcome.value.note}${rejectedLine(rejected)}`, payload: { drafts, origin: originOf(outcome.info) } }
      : { kind: 'text', text: `${outcome.value.note}${rejectedLine(rejected)}` },
    outcome.fallback,
  );
}

/* ------------------------------------------------------------------ */
/* Propuestas de objetivo                                              */
/* ------------------------------------------------------------------ */

export interface AcceptResult {
  goalId: string;
  questIds: string[];
  events: RewardEvent[];
}

/**
 * Acepta un plan propuesto: crea el objetivo, sus subhabilidades y las misiones
 * elegidas en una sola transacción (todo o nada). Las fases 0 y 1 quedan
 * aceptadas; el resto, disponibles en el tablero para cuando llegue su momento.
 */
export async function acceptGoalProposal(messageId: string, include: number[]): Promise<AcceptResult> {
  return db.transaction('rw', db.tables, async () => {
    const message = await db.systemMessages.get(messageId);
    if (!message || message.kind !== 'goal_proposal') throw new UserFacingError('La propuesta ya no existe.');
    const payload = readPayload(message, GoalProposalPayloadSchema);
    if (!payload) throw new UserFacingError('La propuesta está dañada y no se puede aceptar.');
    if (payload.status !== 'pending') throw new UserFacingError('Esta propuesta ya no está pendiente.');
    const { plan } = sanitizePlan(payload.plan);
    if (!plan) throw new UserFacingError('El plan no supera la validación y no se puede aceptar.');

    const chosen = [...new Set(include)].filter((i) => Number.isInteger(i) && i >= 0 && i < plan.quests.length).sort((a, b) => a - b);
    if (!chosen.length) throw new UserFacingError('Elige al menos una misión del plan.');
    const quests = chosen.map((i) => plan.quests[i]!);

    const today = toLocalDateKey();
    const subSkillIds: string[] = [];
    for (const s of plan.goal.subSkills) subSkillIds.push((await findOrCreateSubSkill({ skillId: s.skillId, name: s.name }, 'system')).id);
    const goal = await createGoal(
      {
        title: plan.goal.title,
        description: plan.goal.description,
        skillIds: plan.goal.skillIds,
        subSkillIds,
        targetDate: plan.goal.targetDays ? addDays(today, plan.goal.targetDays) : undefined,
        plan: { summary: plan.summary, phases: plan.phases },
      },
      payload.origin,
    );

    const questIds: string[] = [];
    const events: RewardEvent[] = [];
    let active = 0;
    for (const q of quests) {
      const { phase, key: _key, ...draft } = q;
      const accept = (phase ?? 0) <= 1;
      const result = await createQuestFromDraft(draft, { origin: payload.origin, goalId: goal.id, accept });
      questIds.push(result.quest.id);
      events.push(...result.events);
      if (accept) active += 1;
    }

    await db.systemMessages.update(messageId, { payload: { ...payload, status: 'accepted', goalId: goal.id, questIds } satisfies GoalProposalPayload });
    const later = questIds.length - active;
    await postMessage({
      role: 'system',
      kind: 'notification',
      banner: 'QUEST GENERATED',
      text: `Objetivo «${goal.title}» registrado con ${questIds.length} ${questIds.length === 1 ? 'misión' : 'misiones'}: ${active} ${active === 1 ? 'activa' : 'activas'} ahora${
        later ? ` y ${later} ${later === 1 ? 'disponible' : 'disponibles'} en tu tablero para cuando llegue su fase` : ''
      }. ${payload.origin === 'system_ai' ? 'Plan propuesto por el proveedor de IA y validado por la app.' : 'Plan generado en modo local con reglas deterministas.'}`,
      source: 'app',
    });
    return { goalId: goal.id, questIds, events };
  });
}

export async function dismissProposal(messageId: string): Promise<void> {
  await db.transaction('rw', db.systemMessages, async () => {
    const message = await db.systemMessages.get(messageId);
    const payload = message ? readPayload(message, GoalProposalPayloadSchema) : null;
    if (!payload) throw new UserFacingError('La propuesta ya no existe.');
    if (payload.status !== 'pending') return;
    await db.systemMessages.update(messageId, { payload: { ...payload, status: 'dismissed' } satisfies GoalProposalPayload });
  });
}

/* ------------------------------------------------------------------ */
/* Informe semanal                                                     */
/* ------------------------------------------------------------------ */

async function loadWeeklyData(week: string, today: string): Promise<WeeklyData> {
  const [player, transactions, logs, quests, evaluations, achievements] = await Promise.all([
    db.players.get('player'),
    db.xpTransactions.toArray(),
    db.dailyLogs.toArray(),
    db.quests.toArray(),
    db.evaluations.toArray(),
    db.achievements.toArray(),
  ]);
  return {
    week,
    today,
    since: player ? isoToLocalDateKey(player.createdAt) : today,
    transactions,
    logs,
    quests: quests.map((q) => ({ id: q.id, title: q.title, skillId: q.skillId })),
    evaluations,
    achievements,
  };
}

const weekLabel = (start: string, end: string) => `${formatShortDate(start)} – ${formatShortDate(end)}`;

/** Informe de una semana (por defecto, la actual). Los datos los calcula la app. */
export async function generateWeeklyReport(options: { week?: string; auto?: boolean } = {}): Promise<SystemMessage> {
  const today = toLocalDateKey();
  const stats = computeWeeklyStats(await loadWeeklyData(options.week ?? isoWeekKey(today), today));
  // El informe automático (al abrir la app) no consulta proveedores remotos.
  const outcome: Outcome<ReturnType<typeof localWeeklyInsights>> = options.auto
    ? { value: localWeeklyInsights(stats), info: LOCAL_INFO }
    : await run((provider, ctx) => provider.weeklyInsights(stats, ctx));
  return reply(
    outcome.info,
    {
      kind: 'weekly_report',
      banner: options.auto ? 'WEEKLY REPORT AVAILABLE' : 'WEEKLY REPORT',
      text: `Informe de la semana ${weekLabel(stats.start, stats.end)}${stats.partial ? ' (en curso)' : ''}.`,
      payload: { stats, insights: outcome.value, origin: originOf(outcome.info) },
    },
    outcome.fallback,
  );
}

let autoReport: Promise<boolean> | null = null;

/** Al abrir la app: informe de la semana anterior si aún no existe (una vez por semana). */
export function maybeAutoWeeklyReport(): Promise<boolean> {
  autoReport ??= (async () => {
    const today = toLocalDateKey();
    const lastWeek = isoWeekKey(addDays(today, -7));
    const claimed = await db.transaction('rw', [db.settings, db.players], async () => {
      const [settings, player] = await Promise.all([db.settings.get('settings'), db.players.get('player')]);
      if (!settings || !player || !settings.system.autoWeeklyReport || settings.lastWeeklyReportWeek === lastWeek) return false;
      await updateSettings({ lastWeeklyReportWeek: lastWeek });
      // Si el jugador despertó después de esa semana, no hay nada que resumir.
      return isoToLocalDateKey(player.createdAt) <= addDays(weekKeyStart(lastWeek), 6);
    });
    if (claimed) await generateWeeklyReport({ week: lastWeek, auto: true });
    return claimed;
  })().finally(() => {
    autoReport = null;
  });
  return autoReport;
}

/* ------------------------------------------------------------------ */
/* Conexión remota                                                     */
/* ------------------------------------------------------------------ */

export async function testRemoteConnection(endpoint: string, timeoutMs: number): Promise<{ ok: boolean; message: string }> {
  try {
    const provider = new RemoteProvider(endpoint, timeoutMs);
    const pong = await provider.ping();
    const details = [pong.provider, pong.model].filter(Boolean).join(' · ');
    return { ok: true, message: `Conexión correcta con ${provider.info.label.replace('IA remota · ', '')}${details ? ` (${truncate(details, 80)})` : ''}.` };
  } catch (e) {
    return { ok: false, message: e instanceof ProviderError ? `No se pudo conectar: ${truncate(e.message, 200)}.` : errorMessage(e) };
  }
}
