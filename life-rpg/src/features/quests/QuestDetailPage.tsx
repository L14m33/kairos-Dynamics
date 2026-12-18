import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  Ban,
  Circle,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Crown,
  ExternalLink,
  FileQuestion,
  FileText,
  Hourglass,
  ImageIcon,
  Link2,
  ListChecks,
  NotebookPen,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Send,
  Sparkles,
  Target,
  Trash2,
  Undo2,
} from 'lucide-react';
import { CATEGORY_INFO, DIFFICULTY_LABELS, EVALUATION_METHOD_LABELS, REQUIREMENT_KIND_LABELS, STATUS_INFO } from '@/domain/questLabels';
import { acceptsEvidence, canDo, canResubmit, isEditable, requirementStates, type QuestAction } from '@/domain/questRules';
import type { DailyLog, Evaluation, Evidence, EvidenceRequirement, Quest } from '@/domain/schemas';
import { RANK_INFO } from '@/domain/ranks';
import { SKILLS } from '@/domain/skills';
import { addQuestEvidence, removeQuestEvidence, submissionStatus, transitionQuest } from '@/services/questService';
import { useCelebrate } from '@/hooks/useCelebrate';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { TextAreaField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Panel } from '@/components/ui/Panel';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { LogFormSheet } from '@/features/journal/LogFormSheet';
import { cn } from '@/lib/cn';
import { formatDay, formatLongDate, formatMinutes, formatTime, isoToLocalDateKey } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { truncate } from '@/lib/text';
import { AddEvidenceSheet } from './AddEvidenceSheet';
import { DeadlineText, QuestStatusBadge, RECURRENCE_LABEL } from './QuestCard';
import { useQuestDetail, type QuestDetailData } from './useQuests';

const ORIGIN_LABEL: Record<Quest['origin'], string> = {
  manual: 'Creada por ti',
  system_local: 'Generada por THE SYSTEM · modo local',
  system_ai: 'Propuesta por IA y validada por la app',
};

const STEPS = ['Disponible', 'Aceptada', 'En curso', 'Entregada', 'Evaluada', 'Completada'] as const;

function stepIndex(status: Quest['status']): number {
  switch (status) {
    case 'available':
      return 0;
    case 'accepted':
      return 1;
    case 'in_progress':
      return 2;
    case 'submitted':
      return 3;
    case 'completed':
      return 5;
    default:
      return -1;
  }
}

export default function QuestDetailPage() {
  const { questId } = useParams();
  const data = useQuestDetail(questId);
  if (data === undefined) return <InlineLoading label="Cargando misión" />;
  if (data === null) {
    return (
      <div className="page">
        <PageHeader title="Misión no encontrada" back="/quests" />
        <EmptyState icon={FileQuestion} title="Esta misión ya no existe" action={<ButtonLink to="/quests">Volver al tablero</ButtonLink>} />
      </div>
    );
  }
  return <QuestDetail data={data} />;
}

function QuestDetail({ data }: { data: QuestDetailData }) {
  const { quest, evidence, evaluations, goal, subSkill, linkedLogs } = data;
  const navigate = useNavigate();
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState<QuestAction | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; requirement: EvidenceRequirement | null }>({ open: false, requirement: null });
  const [logForm, setLogForm] = useState<{ open: boolean; requirementId?: string }>({ open: false });
  const [rejectOpen, setRejectOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [removing, setRemoving] = useState<Evidence | null>(null);

  const states = requirementStates(quest, evidence);
  const cycleEvaluations = evaluations.filter((e) => (e.cycleKey ?? undefined) === (quest.cycleKey ?? undefined));
  const lastFailed = cycleEvaluations.find((e) => !e.passed);
  const lastPassed = evaluations.find((e) => e.passed);
  const submission = useLiveQuery(
    () => (canDo(quest, 'submit') ? submissionStatus(quest.id) : Promise.resolve(null)),
    [quest.id, quest.status, quest.updatedAt, evidence.length],
  );
  const retry = lastFailed && quest.assessment ? canResubmit(quest, lastFailed, evidence) : undefined;
  const editable = isEditable(quest);
  const openEvidence = acceptsEvidence(quest);

  const run = async (action: QuestAction, options?: { reason?: string }) => {
    setBusy(action);
    try {
      const { events } = await transitionQuest(quest.id, action, options);
      celebrate(events);
      const messages: Partial<Record<QuestAction, string>> = {
        accept: 'Misión aceptada. Reúne la evidencia para entregarla.',
        start: 'Misión en curso.',
        pause: 'Misión en pausa. Tu evidencia se conserva.',
        withdraw: 'Entrega retirada. Puedes mejorar la evidencia.',
        reject: 'Misión rechazada. Está en el archivo por si la reconsideras.',
        reconsider: 'La misión vuelve a estar disponible.',
        archive: 'Misión archivada.',
        unarchive: 'Misión restaurada.',
      };
      if (action === 'submit') {
        toast.push({ tone: 'system', title: 'Entrega registrada', message: 'Ahora evalúala con la rúbrica.' });
        navigate(`/quests/${quest.id}/evaluate`);
      } else if (messages[action]) {
        toast.push({ tone: action === 'reject' || action === 'archive' ? 'info' : 'success', title: messages[action]! });
      }
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo completar la acción', message: errorMessage(e), durationMs: 6000 });
    } finally {
      setBusy(null);
    }
  };

  const linkLog = async (logId: string, requirementId: string) => {
    try {
      await addQuestEvidence(quest.id, requirementId, { kind: 'log', linkedLogId: logId });
      toast.push({ tone: 'success', title: 'Registro vinculado como evidencia' });
    } catch (e) {
      toast.push({ tone: 'error', title: 'El registro se guardó, pero no se pudo vincular', message: errorMessage(e), durationMs: 6000 });
    }
  };

  const logRequirement = quest.evidenceRequirements.find((r) => r.kind === 'log' || r.kind === 'any');

  return (
    <div className="page">
      <PageHeader
        kicker={quest.rankTrial ? `[ RANK TRIAL ${quest.rankTrial} ]` : `[ ${CATEGORY_INFO[quest.category].name} QUEST ]`}
        title={quest.title}
        back="/quests"
        actions={editable ? <ButtonLink to={`/quests/${quest.id}/edit`} icon={Pencil} aria-label="Editar misión" /> : undefined}
      />

      <div className="space-y-4">
        <Panel corners>
          <div className="flex items-start gap-3">
            <SkillBadge skillId={quest.skillId} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <QuestStatusBadge quest={quest} />
                <span className="badge text-aether-300" title="XP máxima al aprobar la evaluación">
                  <Sparkles size={12} aria-hidden /> {quest.xpReward} XP
                </span>
              </div>
              <p className="mt-1.5 text-sm text-ink-200">
                {SKILLS[quest.skillId].name}
                {subSkill ? ` · ${subSkill.name}` : ''} · Dificultad {quest.difficulty} ({DIFFICULTY_LABELS[quest.difficulty].toLowerCase()})
              </p>
            </div>
          </div>
          {quest.rankTrial ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-gold-400/30 bg-gold-400/8 px-3 py-2 text-sm text-gold-300">
              <Crown size={16} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                Prueba de Rango {quest.rankTrial}: superarla te asciende al rango {quest.rankTrial} · {RANK_INFO[quest.rankTrial].title}.
              </span>
            </p>
          ) : null}
          <p className="mt-3 text-[0.95rem] text-ink-50">{quest.objective}</p>
          {quest.description ? <p className="mt-2 whitespace-pre-line text-sm text-ink-300">{quest.description}</p> : null}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Meta label="Tiempo estimado">
              <Clock size={14} aria-hidden /> {formatMinutes(quest.estimatedMinutes)}
            </Meta>
            <Meta label="Evaluación">{EVALUATION_METHOD_LABELS[quest.evaluationMethod]}</Meta>
            <Meta label="Nota mínima">{quest.passThreshold} / 100</Meta>
            <Meta label="Creada">{formatLongDate(quest.createdAt)}</Meta>
            {quest.deadline ? (
              <Meta label="Fecha límite">{quest.status === 'completed' ? formatDay(quest.deadline) : <DeadlineText deadline={quest.deadline} />}</Meta>
            ) : null}
            {quest.recurrence !== 'none' ? (
              <Meta label="Repetición">
                <Repeat size={14} aria-hidden /> {RECURRENCE_LABEL[quest.recurrence]}
              </Meta>
            ) : null}
            {goal ? (
              <Meta label="Objetivo">
                <Link to={`/quests/goals/${goal.id}`} className="inline-flex min-w-0 items-center gap-1 text-arcane-300 underline-offset-2 hover:underline">
                  <Target size={14} aria-hidden /> <span className="truncate">{goal.title}</span>
                </Link>
              </Meta>
            ) : null}
            <Meta label="Origen">{ORIGIN_LABEL[quest.origin]}</Meta>
          </dl>
        </Panel>

        <NextStep
          quest={quest}
          busy={busy}
          run={run}
          submission={submission}
          missing={states.filter((s) => !s.satisfied).length}
          lastFailed={lastFailed}
          lastPassed={lastPassed}
          retryReason={retry && !retry.allowed ? retry.reason : undefined}
          onReject={() => setRejectOpen(true)}
        />

        {quest.evidenceRequirements.length > 0 || quest.assessment ? (
          <Panel title="Evidencia" icon={Paperclip}>
            {quest.recurrence !== 'none' && quest.cycleKey ? (
              <p className="mb-3 text-xs text-ink-400">
                Ciclo actual: {quest.recurrence === 'daily' ? formatDay(quest.cycleKey) : `semana ${quest.cycleKey.split('-W')[1]}`}. Cada ciclo necesita evidencia nueva.
              </p>
            ) : null}
            <ul className="space-y-3">
              {states.map(({ requirement, evidence: items, satisfied }) => (
                <li key={requirement.id} className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3">
                  <div className="flex items-start gap-2.5">
                    {satisfied ? (
                      <CircleCheck size={20} className="mt-0.5 shrink-0 text-success-400" aria-label="Requisito cumplido" />
                    ) : (
                      <Circle size={20} className="mt-0.5 shrink-0 text-ink-500" aria-label="Requisito pendiente" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">{REQUIREMENT_KIND_LABELS[requirement.kind]}</p>
                      <p className="text-sm text-ink-100">{requirement.description}</p>
                      {requirement.minChars ? <p className="text-xs text-ink-400">Texto de al menos {requirement.minChars} caracteres</p> : null}
                    </div>
                  </div>
                  {items.length > 0 ? (
                    <ul className="mt-3 space-y-2">
                      {items.map((e) => (
                        <EvidenceRow key={e.id} evidence={e} log={e.linkedLogId ? linkedLogs.get(e.linkedLogId) : undefined} onRemove={openEvidence ? () => setRemoving(e) : undefined} />
                      ))}
                    </ul>
                  ) : null}
                  {openEvidence ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" icon={Plus} onClick={() => setSheet({ open: true, requirement })}>
                        Añadir evidencia
                      </Button>
                      {requirement.kind === 'log' ? (
                        <Button size="sm" variant="ghost" icon={NotebookPen} onClick={() => setLogForm({ open: true, requirementId: requirement.id })}>
                          Registrar y vincular
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
              {quest.assessment ? (
                <li className="rounded-xl border border-mystic-400/20 bg-void-900/50 p-3">
                  <div className="flex items-start gap-2.5">
                    <ClipboardCheck size={20} className="mt-0.5 shrink-0 text-mystic-300" aria-hidden />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">Examen</p>
                      <p className="text-sm text-ink-100">
                        {quest.assessment.questions.length} preguntas · se responden al evaluar la misión.
                      </p>
                      {quest.assessment.note ? <p className="text-xs text-ink-400">{quest.assessment.note}</p> : null}
                    </div>
                  </div>
                </li>
              ) : null}
            </ul>
            {quest.status === 'available' ? <p className="mt-3 text-sm text-ink-400">Acepta la misión para empezar a añadir evidencia.</p> : null}
          </Panel>
        ) : null}

        <Panel title="Criterios de evaluación" icon={ListChecks}>
          <ul className="space-y-2">
            {quest.criteria.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-ink-100">{c.text}</span>
                <span className="shrink-0 text-xs text-ink-400">
                  peso {c.weight}
                  {c.required ? <span className="text-warn-300"> · obligatorio</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        {evaluations.length > 0 ? (
          <Panel title="Evaluaciones" icon={ClipboardCheck}>
            <ul className="space-y-3">
              {evaluations.map((e) => (
                <EvaluationRow key={e.id} evaluation={e} quest={quest} />
              ))}
            </ul>
          </Panel>
        ) : null}

        <SecondaryActions quest={quest} busy={busy} onReject={() => setRejectOpen(true)} onArchive={() => setArchiveOpen(true)} />
      </div>

      <AddEvidenceSheet
        open={sheet.open}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        quest={quest}
        requirement={sheet.requirement}
        linkedLogIds={[...linkedLogs.keys()]}
        onLogNow={() => {
          const requirementId = sheet.requirement?.id;
          setSheet((s) => ({ ...s, open: false }));
          setLogForm({ open: true, requirementId });
        }}
      />
      <LogFormSheet
        open={logForm.open}
        onClose={() => setLogForm((s) => ({ ...s, open: false }))}
        skillId={quest.skillId}
        questId={quest.id}
        onSaved={(result) => {
          const requirementId = logForm.requirementId ?? logRequirement?.id;
          if (requirementId && acceptsEvidence(quest)) void linkLog(result.log.id, requirementId);
        }}
      />
      <RejectSheet open={rejectOpen} onClose={() => setRejectOpen(false)} onConfirm={(reason) => run('reject', { reason })} />
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={() => run('archive')}
        title="¿Archivar la misión?"
        message="Saldrá de tu tablero y quedará en el archivo. Puedes restaurarla cuando quieras; su evidencia y su historial se conservan."
        confirmLabel="Archivar"
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await removeQuestEvidence(removing.id);
            toast.push({ tone: 'info', title: 'Evidencia quitada' });
          } catch (e) {
            toast.push({ tone: 'error', title: 'No se pudo quitar', message: errorMessage(e) });
          }
        }}
        title="¿Quitar esta evidencia?"
        message="Dejará de contar para la entrega. Si es un registro del diario, el registro se conserva."
        confirmLabel="Quitar"
        tone="danger"
      />
    </div>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-400">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-ink-100">{children}</dd>
    </div>
  );
}

interface NextStepProps {
  quest: Quest;
  busy: QuestAction | null;
  run: (action: QuestAction) => Promise<void>;
  submission: { ready: boolean; reason?: string } | null | undefined;
  missing: number;
  lastFailed?: Evaluation;
  lastPassed?: Evaluation;
  retryReason?: string;
  onReject: () => void;
}

/** Paso actual del ciclo de vida y la acción principal que corresponde. */
function NextStep({ quest, busy, run, submission, missing, lastFailed, lastPassed, retryReason, onReject }: NextStepProps) {
  const index = stepIndex(quest.status);
  let hint: ReactNode;
  let actions: ReactNode = null;
  switch (quest.status) {
    case 'available':
      hint = 'Revisa la misión. Si te sirve, acéptala; si no, recházala o edítala antes de aceptarla.';
      actions = (
        <>
          <Button variant="primary" icon={Play} loading={busy === 'accept'} onClick={() => void run('accept')} className="flex-[2]">
            Aceptar misión
          </Button>
          <Button variant="secondary" icon={Ban} onClick={onReject} className="flex-1">
            Rechazar
          </Button>
        </>
      );
      break;
    case 'accepted':
      hint = quest.pausedAt
        ? 'Misión en pausa. Tu evidencia se conserva: retómala cuando quieras.'
        : quest.evidenceRequirements.length
          ? 'Empieza a trabajar y añade la evidencia requerida. Al añadir la primera, la misión pasa a EN CURSO.'
          : 'Esta misión se demuestra con un examen. Entrégala cuando estés listo para responder.';
      actions = quest.evidenceRequirements.length ? (
        <Button variant="primary" icon={Play} loading={busy === 'start'} onClick={() => void run('start')} block>
          {quest.pausedAt ? 'Retomar misión' : 'Empezar misión'}
        </Button>
      ) : (
        <Button variant="primary" icon={ClipboardCheck} loading={busy === 'submit'} onClick={() => void run('submit')} disabled={submission ? !submission.ready : true} block>
          Presentar examen
        </Button>
      );
      break;
    case 'in_progress':
      hint = submission?.ready
        ? 'Tienes toda la evidencia. Entrega la misión para evaluarla.'
        : (retryReason ?? submission?.reason ?? (missing ? `Faltan ${missing} requisito${missing === 1 ? '' : 's'} de evidencia.` : 'Comprobando la entrega…'));
      actions = (
        <>
          <Button variant="primary" icon={quest.assessment && !quest.evidenceRequirements.length ? ClipboardCheck : Send} loading={busy === 'submit'} onClick={() => void run('submit')} disabled={!submission?.ready} className="flex-[2]">
            {quest.assessment && !quest.evidenceRequirements.length ? 'Presentar examen' : 'Entregar para evaluación'}
          </Button>
          <Button variant="secondary" icon={Pause} loading={busy === 'pause'} onClick={() => void run('pause')} className="flex-1">
            Pausar
          </Button>
        </>
      );
      break;
    case 'submitted':
      hint = 'Entregada. Evalúala con la rúbrica: la XP solo se otorga si apruebas.';
      actions = (
        <>
          <ButtonLink to={`/quests/${quest.id}/evaluate`} variant="primary" icon={ClipboardCheck} className="flex-[2]">
            Evaluar ahora
          </ButtonLink>
          <Button variant="secondary" icon={Undo2} loading={busy === 'withdraw'} onClick={() => void run('withdraw')} className="flex-1">
            Retirar
          </Button>
        </>
      );
      break;
    case 'completed':
      hint = lastPassed
        ? `Completada con ${lastPassed.score}/100${lastPassed.xpGranted ? ` · +${lastPassed.xpGranted} XP` : ''}.${
            quest.recurrence === 'daily' ? ' Se renovará mañana.' : quest.recurrence === 'weekly' ? ' Se renovará el próximo lunes.' : ''
          }`
        : 'Misión completada.';
      break;
    case 'rejected':
      hint = quest.rejectionReason ? `Rechazada: «${quest.rejectionReason}».` : 'Rechazaste esta misión.';
      actions = (
        <Button variant="secondary" icon={RotateCcw} loading={busy === 'reconsider'} onClick={() => void run('reconsider')} block>
          Reconsiderar
        </Button>
      );
      break;
    case 'archived':
      hint = `Archivada${quest.archivedFrom ? ` (estaba ${STATUS_INFO[quest.archivedFrom].label.toLowerCase()})` : ''}.`;
      actions = (
        <Button variant="secondary" icon={ArchiveRestore} loading={busy === 'unarchive'} onClick={() => void run('unarchive')} block>
          Restaurar
        </Button>
      );
      break;
  }

  return (
    <Panel variant="system" corners aria-label="Siguiente paso">
      {index >= 0 ? (
        <div>
          <div className="flex gap-1" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={cn('h-1.5 flex-1 rounded-full', i <= index ? 'bg-aether-400 shadow-[0_0_8px_rgb(63_216_255/0.6)]' : 'bg-void-600')} />
            ))}
          </div>
          <p className="mt-2 font-hud text-xs uppercase tracking-[0.14em] text-aether-300">
            Paso {index + 1} de {STEPS.length} · {STEPS[index]}
          </p>
        </div>
      ) : null}
      {lastFailed && quest.status === 'in_progress' ? (
        <p className="mt-2 flex items-start gap-2 text-sm text-warn-300">
          <Hourglass size={16} className="mt-0.5 shrink-0" aria-hidden /> Última evaluación: {lastFailed.score}/100, no superada. Mejora tu entrega y vuelve a intentarlo.
        </p>
      ) : null}
      <p className="mt-2 text-sm text-ink-200" aria-live="polite">
        {hint}
      </p>
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </Panel>
  );
}

function SecondaryActions({ quest, busy, onReject, onArchive }: { quest: Quest; busy: QuestAction | null; onReject: () => void; onArchive: () => void }) {
  const showReject = canDo(quest, 'reject') && quest.status !== 'available';
  const showArchive = canDo(quest, 'archive');
  if (!showReject && !showArchive) return null;
  return (
    <div role="group" aria-label="Más acciones" className="flex flex-wrap justify-center gap-2 pt-1">
      {showReject ? (
        <Button variant="ghost" size="sm" icon={Ban} onClick={onReject} disabled={!!busy}>
          Abandonar misión
        </Button>
      ) : null}
      {showArchive ? (
        <Button variant="ghost" size="sm" icon={Archive} onClick={onArchive} loading={busy === 'archive'}>
          Archivar
        </Button>
      ) : null}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

function EvidenceRow({ evidence: e, log, onRemove }: { evidence: Evidence; log?: DailyLog; onRemove?: () => void }) {
  const Icon = e.kind === 'text' ? FileText : e.kind === 'link' ? Link2 : e.kind === 'image' ? ImageIcon : NotebookPen;
  return (
    <li className="flex items-start gap-3 rounded-lg border border-arcane-400/10 bg-void-850/60 p-2.5">
      {e.kind === 'image' && e.imageDataUrl ? (
        <img src={e.imageDataUrl} alt={e.caption ?? 'Imagen de evidencia'} className="size-14 shrink-0 rounded-md object-cover" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-arcane-500/10 text-arcane-300" aria-hidden>
          <Icon size={18} />
        </span>
      )}
      <div className="min-w-0 flex-1 text-sm">
        {e.kind === 'text' ? (
          e.text && e.text.length > 220 ? (
            <details>
              <summary className="cursor-pointer text-ink-100">{truncate(e.text, 220)}</summary>
              <p className="mt-2 whitespace-pre-line text-ink-200">{e.text}</p>
            </details>
          ) : (
            <p className="whitespace-pre-line text-ink-100">{e.text}</p>
          )
        ) : null}
        {e.kind === 'link' && e.url ? (
          <a href={e.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-arcane-300 underline-offset-2 hover:underline">
            <span className="truncate">{hostOf(e.url)}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        ) : null}
        {e.kind === 'log' ? (
          log ? (
            <p className="text-ink-100">
              {log.activity} <span className="text-xs text-ink-400">· {formatDay(log.date)}</span>
            </p>
          ) : (
            <p className="text-ink-400">Registro del diario no disponible</p>
          )
        ) : null}
        {e.caption ? <p className="text-xs text-ink-400">{e.caption}</p> : null}
        <p className="mt-0.5 text-xs text-ink-500">
          Añadida {formatDay(isoToLocalDateKey(e.createdAt))} · {formatTime(e.createdAt)}
        </p>
      </div>
      {onRemove ? <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} aria-label="Quitar evidencia" /> : null}
    </li>
  );
}

function EvaluationRow({ evaluation: e, quest }: { evaluation: Evaluation; quest: Quest }) {
  const criterion = new Map(quest.criteria.map((c) => [c.id, c.text]));
  const levelLabel = { met: 'Cumplido', partial: 'Parcial', not_met: 'No cumplido' } as const;
  return (
    <li className={cn('rounded-xl border p-3', e.passed ? 'border-success-400/30 bg-success-400/5' : 'border-warn-400/25 bg-warn-400/5')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn('font-hud text-sm font-semibold tracking-[0.12em]', e.passed ? 'text-success-300' : 'text-warn-300')}>
          {e.passed ? 'PASSED' : 'NOT PASSED'} · {e.score}/100
        </p>
        <p className="text-xs text-ink-400">
          {formatLongDate(e.createdAt)} · {formatTime(e.createdAt)}
        </p>
      </div>
      <p className="mt-1 text-xs text-ink-300">
        {e.evaluator === 'auto' ? 'Corrección automática de preguntas + rúbrica' : e.evaluator === 'ai_assisted' ? 'Sugerencia de IA confirmada por ti' : 'Rúbrica manual (autoevaluación)'}
        {e.xpGranted ? ` · +${e.xpGranted} XP` : ' · sin XP'}
      </p>
      <p className="mt-2 whitespace-pre-line text-sm text-ink-200">{e.feedback}</p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-arcane-300">Detalle de la rúbrica</summary>
        <ul className="mt-2 space-y-1">
          {e.criteriaResults.map((r) => (
            <li key={r.criterionId} className="flex justify-between gap-3">
              <span className="text-ink-200">{criterion.get(r.criterionId) ?? 'Criterio eliminado'}</span>
              <span className={cn('shrink-0', r.level === 'met' ? 'text-success-300' : r.level === 'partial' ? 'text-warn-300' : 'text-danger-300')}>{levelLabel[r.level]}</span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

function RejectSheet({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Rechazar misión"
      description="La misión irá al archivo. Puedes reconsiderarla más adelante."
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={busy}
            className="flex-[2]"
            onClick={async () => {
              setBusy(true);
              await onConfirm(reason);
              setBusy(false);
              setReason('');
              onClose();
            }}
          >
            Rechazar
          </Button>
        </div>
      }
    >
      <TextAreaField
        label="Motivo (opcional)"
        rows={3}
        maxLength={300}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        help="Ayuda a THE SYSTEM a proponerte misiones más adecuadas."
      />
    </Sheet>
  );
}
