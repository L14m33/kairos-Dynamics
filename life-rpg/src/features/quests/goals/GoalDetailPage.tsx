import { useState } from 'react';
import { useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, BotMessageSquare, CalendarDays, CircleCheck, FileQuestion, Pencil, Plus, ScrollText } from 'lucide-react';
import { db } from '@/db/db';
import type { Goal, Quest } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { goalProgress, setGoalStatus } from '@/services/goalService';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Panel } from '@/components/ui/Panel';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/Toast';
import { formatLongDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { QuestCard } from '../QuestCard';

const GROUPS: Array<{ title: string; match: (q: Quest) => boolean }> = [
  { title: 'En curso', match: (q) => q.status === 'accepted' || q.status === 'in_progress' || q.status === 'submitted' },
  { title: 'Disponibles', match: (q) => q.status === 'available' },
  { title: 'Completadas', match: (q) => q.status === 'completed' },
  { title: 'Archivadas o rechazadas', match: (q) => q.status === 'archived' || q.status === 'rejected' },
];

export default function GoalDetailPage() {
  const { goalId } = useParams();
  const data = useLiveQuery(async () => {
    if (!goalId) return null;
    const goal = await db.goals.get(goalId);
    if (!goal) return null;
    const quests = await db.quests.where('goalId').equals(goalId).toArray();
    const passed = quests.length ? await db.evaluations.where('questId').anyOf(quests.map((q) => q.id)).toArray() : [];
    return { goal, quests, everCompleted: new Set(passed.filter((e) => e.passed).map((e) => e.questId)) };
  }, [goalId]);

  if (data === undefined) return <InlineLoading label="Cargando objetivo" />;
  if (data === null) {
    return (
      <div className="page">
        <PageHeader title="Objetivo no encontrado" back="/quests?view=goals" />
        <EmptyState icon={FileQuestion} title="Este objetivo ya no existe" action={<ButtonLink to="/quests?view=goals">Ver objetivos</ButtonLink>} />
      </div>
    );
  }
  return <GoalDetail goal={data.goal} quests={data.quests} everCompleted={data.everCompleted} />;
}

function GoalDetail({ goal, quests, everCompleted }: { goal: Goal; quests: Quest[]; everCompleted: Set<string> }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<Goal['status'] | null>(null);
  const progress = goalProgress(quests, everCompleted);
  const firstSkill = goal.skillIds[0];
  const newQuestUrl = `/quests/new?goal=${goal.id}${firstSkill ? `&skill=${firstSkill}` : ''}`;

  const change = async (status: Goal['status']) => {
    try {
      await setGoalStatus(goal.id, status);
      toast.push({
        tone: 'success',
        title: status === 'completed' ? 'Objetivo logrado' : status === 'archived' ? 'Objetivo archivado' : 'Objetivo reactivado',
      });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo actualizar', message: errorMessage(e) });
    }
  };

  const sorted = [...quests].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="page">
      <PageHeader
        kicker={goal.status === 'completed' ? '[ OBJECTIVE ACHIEVED ]' : goal.status === 'archived' ? '[ ARCHIVED OBJECTIVE ]' : '[ OBJECTIVE ]'}
        title={goal.title}
        back="/quests?view=goals"
        actions={<ButtonLink to={`/quests/goals/${goal.id}/edit`} icon={Pencil} aria-label="Editar objetivo" />}
      />
      <div className="space-y-4">
        <Panel corners>
          <div className="flex flex-wrap gap-2">
            {goal.skillIds.map((id) => (
              <span key={id} className="inline-flex items-center gap-2 rounded-xl border border-arcane-400/15 bg-void-900/50 py-1 pr-3 pl-1">
                <SkillBadge skillId={id} size="sm" />
                <span className="font-hud text-xs font-semibold tracking-[0.1em] text-ink-100">{SKILLS[id].name}</span>
              </span>
            ))}
          </div>
          {goal.description ? <p className="mt-3 whitespace-pre-line text-sm text-ink-200">{goal.description}</p> : null}
          {goal.targetDate ? (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-300">
              <CalendarDays size={14} aria-hidden /> Fecha objetivo: {formatLongDate(goal.targetDate)}
            </p>
          ) : null}
          <ProgressBar
            value={progress.completed}
            max={Math.max(1, progress.total)}
            label={`Progreso de ${goal.title}`}
            valueText={`${progress.completed} de ${progress.total} misiones completadas`}
            className="mt-4"
          />
          <p className="mt-1.5 text-sm text-ink-300">
            {progress.total === 0 ? 'Todavía no tiene misiones.' : `${progress.completed} de ${progress.total} misiones completadas · ${progress.active} en curso · ${progress.available} disponibles`}
          </p>
          {goal.origin !== 'manual' ? <p className="mt-2 text-xs text-ink-400">Plan creado por THE SYSTEM ({goal.origin === 'system_ai' ? 'IA validada por la app' : 'modo local'}).</p> : null}
        </Panel>

        {goal.plan ? (
          <Panel title="Plan">
            {goal.plan.summary ? <p className="text-sm text-ink-200">{goal.plan.summary}</p> : null}
            <ol className="mt-3 space-y-2">
              {goal.plan.phases.map((p, i) => (
                <li key={i} className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3 text-sm">
                  <p className="font-semibold text-ink-50">
                    Fase {i + 1}: {p.title}
                  </p>
                  {p.description ? <p className="mt-1 text-ink-300">{p.description}</p> : null}
                </li>
              ))}
            </ol>
          </Panel>
        ) : null}

        {goal.status === 'active' ? (
          <div className="flex flex-wrap gap-2">
            <ButtonLink to={newQuestUrl} variant="primary" icon={Plus} className="flex-1">
              Nueva misión
            </ButtonLink>
            <ButtonLink to="/system" variant="secondary" icon={BotMessageSquare} className="flex-1">
              Pedir plan a THE SYSTEM
            </ButtonLink>
          </div>
        ) : null}

        <section aria-label="Misiones del objetivo" className="space-y-4">
          {sorted.length === 0 ? (
            <EmptyState icon={ScrollText} title="Sin misiones todavía">
              Divide el objetivo en pasos medibles: cada misión define su evidencia y cómo se evalúa.
            </EmptyState>
          ) : (
            GROUPS.map((g) => {
              const list = sorted.filter(g.match);
              if (!list.length) return null;
              return (
                <div key={g.title}>
                  <h2 className="hud-label mb-2">
                    {g.title} ({list.length})
                  </h2>
                  <ul className="space-y-3">
                    {list.map((q) => (
                      <li key={q.id}>
                        <QuestCard quest={q} completedBefore={q.recurrence !== 'none' && everCompleted.has(q.id)} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </section>

        <div role="group" aria-label="Estado del objetivo" className="flex flex-wrap justify-center gap-2 pt-1">
          {goal.status === 'active' ? (
            <>
              <Button variant="ghost" size="sm" icon={CircleCheck} onClick={() => setConfirm('completed')}>
                Marcar como logrado
              </Button>
              <Button variant="ghost" size="sm" icon={Archive} onClick={() => setConfirm('archived')}>
                Archivar
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" icon={ArchiveRestore} onClick={() => void change('active')}>
              Reactivar objetivo
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => (confirm ? change(confirm) : undefined)}
        title={confirm === 'completed' ? '¿Marcar el objetivo como logrado?' : '¿Archivar el objetivo?'}
        message={
          confirm === 'completed'
            ? 'Quedará en tus objetivos logrados. Sus misiones no cambian: las pendientes siguen en tu tablero.'
            : 'Saldrá de tus objetivos activos. Sus misiones no cambian y puedes reactivarlo cuando quieras.'
        }
        confirmLabel={confirm === 'completed' ? 'Marcar como logrado' : 'Archivar'}
      />
    </div>
  );
}
