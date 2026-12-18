import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, BotMessageSquare, CircleCheck, Flag, Plus, ScrollText, Swords, Target } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { ButtonLink } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { SkillBadge } from '@/components/game/SkillBadge';
import { CATEGORY_INFO } from '@/domain/questLabels';
import { QUEST_CATEGORIES, type Goal, type Quest, type QuestCategory } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { goalProgress } from '@/services/goalService';
import { renewRecurringQuests } from '@/services/questService';
import { formatShortDate } from '@/lib/dates';
import { QuestCard } from './QuestCard';
import { useQuestBoard, type QuestBoardData } from './useQuests';

type View = 'quests' | 'goals';
type StatusFilter = 'active' | 'available' | 'completed' | 'archive';
type CategoryFilter = 'all' | QuestCategory;

const STATUS_FILTERS: StatusFilter[] = ['active', 'available', 'completed', 'archive'];

const STATUS_ORDER: Record<Quest['status'], number> = { submitted: 0, in_progress: 1, accepted: 2, available: 3, completed: 4, rejected: 5, archived: 6 };

function matchesStatus(q: Quest, filter: StatusFilter): boolean {
  switch (filter) {
    case 'active':
      return q.status === 'accepted' || q.status === 'in_progress' || q.status === 'submitted';
    case 'available':
      return q.status === 'available';
    case 'completed':
      return q.status === 'completed';
    case 'archive':
      return q.status === 'archived' || q.status === 'rejected';
  }
}

function sortQuests(list: Quest[]): Quest[] {
  return [...list].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

export default function QuestsPage() {
  const board = useQuestBoard();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'goals' ? 'goals' : 'quests';

  useEffect(() => {
    // Abre el ciclo del día o de la semana de las misiones recurrentes.
    void renewRecurringQuests().catch(() => undefined);
  }, []);

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const activeGoals = board?.goals.filter((g) => g.status === 'active').length;
  const views: TabItem<View>[] = [
    { id: 'quests', label: 'Misiones' },
    { id: 'goals', label: 'Objetivos', count: activeGoals },
  ];

  return (
    <div className="page">
      <PageHeader
        kicker="[ QUEST BOARD ]"
        title="Quests"
        subtitle="Tus objetivos se convierten en misiones. La XP solo llega al aprobar su evaluación."
        actions={
          view === 'quests' ? (
            <ButtonLink to="/quests/new" variant="primary" icon={Plus} aria-label="Nueva misión">
              Nueva
            </ButtonLink>
          ) : (
            <ButtonLink to="/quests/goals/new" variant="primary" icon={Plus} aria-label="Nuevo objetivo">
              Nuevo
            </ButtonLink>
          )
        }
      />
      <Tabs items={views} value={view} onChange={(v) => setParam('view', v === 'goals' ? 'goals' : null)} label="Vista del tablero" panelId="quests-view" className="mb-4" />
      <div id="quests-view" role="tabpanel" aria-label={view === 'goals' ? 'Objetivos' : 'Misiones'}>
        {!board ? (
          <InlineLoading label="Cargando tablero" />
        ) : view === 'goals' ? (
          <GoalList board={board} />
        ) : (
          <QuestList board={board} params={params} setParam={setParam} />
        )}
      </div>
    </div>
  );
}

function QuestList({ board, params, setParam }: { board: QuestBoardData; params: URLSearchParams; setParam: (k: string, v: string | null) => void }) {
  const requested = params.get('status') as StatusFilter | null;
  const status: StatusFilter = requested && STATUS_FILTERS.includes(requested) ? requested : 'active';
  const requestedCat = params.get('cat') as CategoryFilter | null;
  const category: CategoryFilter = requestedCat && (requestedCat === 'all' || QUEST_CATEGORIES.includes(requestedCat as QuestCategory)) ? requestedCat : 'all';

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { active: 0, available: 0, completed: 0, archive: 0 };
    for (const q of board.quests) for (const f of STATUS_FILTERS) if (matchesStatus(q, f)) c[f] += 1;
    return c;
  }, [board.quests]);

  const list = useMemo(
    () => sortQuests(board.quests.filter((q) => matchesStatus(q, status) && (category === 'all' || q.category === category))),
    [board.quests, status, category],
  );
  const pending = board.quests.filter((q) => q.status === 'submitted').length;

  const statusTabs: TabItem<StatusFilter>[] = [
    { id: 'active', label: 'Activas', count: counts.active },
    { id: 'available', label: 'Disponibles', count: counts.available },
    { id: 'completed', label: 'Completadas', count: counts.completed },
    { id: 'archive', label: 'Archivo', count: counts.archive },
  ];

  return (
    <>
      <Tabs items={statusTabs} value={status} onChange={(s) => setParam('status', s === 'active' ? null : s)} label="Filtrar por estado" panelId="quest-list" />
      <ChoiceGroup<CategoryFilter>
        label="Filtrar por categoría"
        value={category}
        onChange={(c) => setParam('cat', c === 'all' ? null : c)}
        className="scroll-x -mx-1 mt-2 mb-4 flex gap-2 px-1 py-1"
        itemClassName="chip shrink-0"
        choices={[
          { value: 'all', label: 'Todas las categorías', render: () => 'Todas' },
          ...QUEST_CATEGORIES.map((c) => ({ value: c as CategoryFilter, label: `${CATEGORY_INFO[c].name}: ${CATEGORY_INFO[c].label}`, render: () => CATEGORY_INFO[c].name })),
        ]}
      />

      {pending > 0 && status !== 'active' ? (
        <button type="button" onClick={() => setParam('status', null)} className="holo-flat mb-4 flex w-full items-center gap-3 p-3 text-left text-sm text-warn-300">
          <Flag size={18} aria-hidden /> {pending === 1 ? '1 misión espera evaluación.' : `${pending} misiones esperan evaluación.`} Ver activas
        </button>
      ) : null}

      <div id="quest-list" role="tabpanel" aria-label={statusTabs.find((t) => t.id === status)?.label}>
        {category !== 'all' ? <p className="mb-3 text-sm text-ink-400">{CATEGORY_INFO[category].description}</p> : null}
        {list.length === 0 ? (
          <QuestEmpty status={status} filtered={category !== 'all'} onShowAvailable={() => setParam('status', 'available')} />
        ) : (
          <ul className="space-y-3">
            {list.map((q) => (
              <li key={q.id}>
                <QuestCard quest={q} goalTitle={q.goalId ? board.goalById.get(q.goalId)?.title : undefined} completedBefore={q.recurrence !== 'none' && board.everCompleted.has(q.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function QuestEmpty({ status, filtered, onShowAvailable }: { status: StatusFilter; filtered: boolean; onShowAvailable: () => void }) {
  if (filtered) {
    return (
      <EmptyState icon={ScrollText} title="Ninguna misión de esta categoría">
        Prueba con otra categoría o crea una misión nueva.
      </EmptyState>
    );
  }
  switch (status) {
    case 'active':
      return (
        <EmptyState
          icon={Swords}
          title="No tienes misiones activas"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-secondary" onClick={onShowAvailable}>
                Ver disponibles
              </button>
              <ButtonLink to="/quests/new" variant="primary" icon={Plus}>
                Crear misión
              </ButtonLink>
            </div>
          }
        >
          Acepta una misión disponible, crea la tuya o pide a THE SYSTEM que convierta un objetivo en misiones.
        </EmptyState>
      );
    case 'available':
      return (
        <EmptyState
          icon={ScrollText}
          title="No hay misiones disponibles"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink to="/system" variant="secondary" icon={BotMessageSquare}>
                Hablar con THE SYSTEM
              </ButtonLink>
              <ButtonLink to="/quests/new" variant="primary" icon={Plus}>
                Crear misión
              </ButtonLink>
            </div>
          }
        >
          Las misiones generadas por THE SYSTEM o por tus análisis aparecerán aquí para que las aceptes, edites o rechaces.
        </EmptyState>
      );
    case 'completed':
      return (
        <EmptyState icon={CircleCheck} title="Aún no completaste misiones">
          Una misión se completa al entregar la evidencia y aprobar su evaluación.
        </EmptyState>
      );
    case 'archive':
      return (
        <EmptyState icon={Archive} title="El archivo está vacío">
          Las misiones rechazadas o archivadas se guardan aquí y puedes restaurarlas cuando quieras.
        </EmptyState>
      );
  }
}

function GoalList({ board }: { board: QuestBoardData }) {
  const byGoal = useMemo(() => {
    const map = new Map<string, Quest[]>();
    for (const q of board.quests) if (q.goalId) map.set(q.goalId, [...(map.get(q.goalId) ?? []), q]);
    return map;
  }, [board.quests]);

  if (board.goals.length === 0) {
    return (
      <EmptyState
        icon={Target}
        title="Define tu primer objetivo"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink to="/system" variant="secondary" icon={BotMessageSquare}>
              Planificar con THE SYSTEM
            </ButtonLink>
            <ButtonLink to="/quests/goals/new" variant="primary" icon={Plus}>
              Nuevo objetivo
            </ButtonLink>
          </div>
        }
      >
        Un objetivo es lo que quieres lograr; las misiones son los pasos medibles para conseguirlo.
      </EmptyState>
    );
  }
  const groups: Array<{ title: string; goals: Goal[] }> = [
    { title: 'Activos', goals: board.goals.filter((g) => g.status === 'active') },
    { title: 'Logrados', goals: board.goals.filter((g) => g.status === 'completed') },
    { title: 'Archivados', goals: board.goals.filter((g) => g.status === 'archived') },
  ].filter((g) => g.goals.length > 0);

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.title} aria-label={`Objetivos ${group.title.toLowerCase()}`}>
          <h2 className="hud-label mb-2">{group.title}</h2>
          <ul className="space-y-3">
            {group.goals.map((goal) => {
              const progress = goalProgress(byGoal.get(goal.id) ?? [], board.everCompleted);
              return (
                <li key={goal.id}>
                  <Link to={`/quests/goals/${goal.id}`} className="holo-flat block p-3.5 transition-colors hover:border-arcane-400/40">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold leading-snug text-ink-50">{goal.title}</h3>
                      <div className="flex shrink-0 -space-x-2">
                        {goal.skillIds.slice(0, 3).map((id) => (
                          <SkillBadge key={id} skillId={id} size="sm" className="ring-2 ring-void-900" />
                        ))}
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-ink-400">
                      {goal.skillIds.map((id) => SKILLS[id].name).join(' · ')}
                      {goal.targetDate ? ` · meta: ${formatShortDate(goal.targetDate)}` : ''}
                    </p>
                    <ProgressBar
                      value={progress.completed}
                      max={Math.max(1, progress.total)}
                      label={`Progreso de ${goal.title}`}
                      valueText={`${progress.completed} de ${progress.total} misiones completadas`}
                      size="sm"
                      className="mt-3"
                    />
                    <p className="mt-1.5 text-xs text-ink-300">
                      {progress.total === 0
                        ? 'Sin misiones todavía: crea la primera desde el objetivo.'
                        : `${progress.completed}/${progress.total} completadas · ${progress.active} en curso · ${progress.available} disponibles`}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

