import { useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, ArrowRight, ChartNoAxesColumn, CircleCheck, CircleX, NotebookPen, ScrollText, Swords, Trophy } from 'lucide-react';
import type { SkillId } from '@/domain/schemas';
import { db } from '@/db/db';
import { usePlayer, useSettings } from '@/hooks/useData';
import { usePlayerStats } from '@/hooks/usePlayerStats';
import { useProgress } from '@/state/progress';
import { loadRecentActivity, type ActivityItem } from '@/services/activityService';
import { SKILL_LIST, SKILLS } from '@/domain/skills';
import { LogFormSheet } from '@/features/journal/LogFormSheet';
import { useTodayJournalRewards } from '@/features/journal/useJournal';
import { RANK_INFO } from '@/domain/ranks';
import { Panel } from '@/components/ui/Panel';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ButtonLink } from '@/components/ui/Button';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { RankEmblem } from '@/components/game/RankEmblem';
import { SkillMeterList } from '@/components/game/SkillMeterList';
import { SkillBadge } from '@/components/game/SkillBadge';
import { SystemSigil } from '@/components/icons';
import { formatDeadline, formatLongDate, formatRelative, nowIso } from '@/lib/dates';
import { formatNumber, formatXpGain } from '@/lib/format';
import { truncate } from '@/lib/text';
import { cn } from '@/lib/cn';

export default function HomePage() {
  const player = usePlayer();
  const progress = useProgress();
  const stats = usePlayerStats();
  const settings = useSettings();
  const lastMessage = useLiveQuery(
    () => db.systemMessages.orderBy('createdAt').reverse().filter((m) => m.role === 'system').first(),
    [],
  );
  const activity = useLiveQuery(() => loadRecentActivity(6), []);

  if (!player || !progress) return <LoadingScreen />;
  const lvl = progress.player;
  const rankInfo = RANK_INFO[progress.rank];

  return (
    <div className="page space-y-4">
      <header className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <SystemSigil size={26} className="text-aether-400 drop-shadow-[0_0_8px_rgb(63_216_255/0.7)]" aria-hidden />
          <div className="leading-none">
            <p className="font-display text-base font-bold tracking-[0.18em] text-ink-50">LIFE RPG</p>
            <p className="mt-0.5 font-display text-[0.625rem] font-semibold tracking-[0.34em] text-mystic-300">THE AWAKENING</p>
          </div>
        </div>
        <p className="text-right text-xs text-ink-400">{formatLongDate(nowIso())}</p>
      </header>

      {/* Ventana de estado del personaje */}
      <section aria-labelledby="status-title" className="holo holo-system hud-corners p-4">
        <h1 id="status-title" className="system-banner text-xs">
          [ CHARACTER STATUS ]
        </h1>
        <div className="mt-3 flex items-center gap-4">
          <PlayerAvatar avatar={player.avatar} name={player.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-hud text-xl font-semibold uppercase tracking-[0.06em] text-ink-50">{player.name}</p>
            {player.title ? <p className="truncate text-sm text-ink-300">{player.title}</p> : null}
            <p className="mt-1 text-sm text-ink-400">
              Rango {progress.rank} · {rankInfo.title}
            </p>
          </div>
          <RankEmblem rank={progress.rank} size="md" />
        </div>

        <div className="mt-4">
          <div className="flex items-end justify-between gap-3">
            <p className="font-hud text-sm font-semibold uppercase tracking-[0.14em] text-arcane-300">
              Nivel <span className="ml-1 text-3xl text-ink-50">{lvl.level}</span>
            </p>
            <p className="text-right text-sm text-ink-300">
              <span className="font-semibold text-ink-100">{formatNumber(progress.totalXp)}</span> XP total
            </p>
          </div>
          <ProgressBar
            className="mt-2"
            size="md"
            value={lvl.xpIntoLevel}
            max={lvl.isMax ? 1 : lvl.xpForNext}
            label={`Progreso hacia el nivel ${lvl.level + 1}`}
            valueText={lvl.isMax ? 'Nivel máximo' : `${lvl.xpIntoLevel} de ${lvl.xpForNext} XP`}
          />
          <p className="mt-1.5 text-xs text-ink-400">
            {lvl.isMax
              ? 'Alcanzaste el nivel máximo.'
              : `${formatNumber(lvl.xpIntoLevel)} / ${formatNumber(lvl.xpForNext)} XP · faltan ${formatNumber(lvl.xpForNext - lvl.xpIntoLevel)} para el nivel ${lvl.level + 1}`}
          </p>
        </div>

        <ul className="mt-4 grid grid-cols-3 divide-x divide-arcane-400/15 rounded-xl border border-arcane-400/15 bg-void-950/40 text-center">
          <StatTile label="Skill Points" value={progress.skillPoints.available} to="/skills" />
          <StatTile label="Misiones" value={stats?.completedQuests ?? 0} to="/quests" />
          <StatTile label="Días activos" value={stats?.activeDays ?? 0} to="/profile" />
        </ul>
      </section>

      {/* Mensaje destacado de THE SYSTEM */}
      <Panel variant="system" title="THE SYSTEM" icon={ScrollText} action={<ModeBadge mode={settings.system.mode} />}>
        {lastMessage ? (
          <div>
            {lastMessage.banner ? <p className="system-banner text-xs">[ {lastMessage.banner} ]</p> : null}
            <p className="mt-1.5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-ink-100">{truncate(lastMessage.text, 260)}</p>
            <p className="mt-2 text-xs text-ink-500">{formatRelative(lastMessage.createdAt)}</p>
          </div>
        ) : (
          <p className="text-sm text-ink-300">THE SYSTEM está en espera.</p>
        )}
        <ButtonLink to="/system" variant="secondary" size="sm" className="mt-3" iconRight={ArrowRight}>
          Abrir THE SYSTEM
        </ButtonLink>
      </Panel>

      <ActiveQuests />

      <QuickJournal />

      {/* Las 8 estadísticas */}
      <Panel
        title="Estadísticas"
        icon={ChartNoAxesColumn}
        action={
          <Link to="/skills" className="text-sm font-semibold text-arcane-300 hover:text-arcane-200">
            Ver skills
          </Link>
        }
      >
        <SkillMeterList progress={progress} />
      </Panel>

      {/* Actividad reciente */}
      <Panel title="Actividad reciente" icon={Activity}>
        {activity === undefined ? null : activity.length === 0 ? (
          <EmptyState icon={NotebookPen} title="Sin actividad todavía">
            Registra lo que hiciste hoy en el diario de una skill o completa una misión para ver tu progreso aquí.
          </EmptyState>
        ) : (
          <ul className="-my-1 divide-y divide-arcane-400/10">
            {activity.map((item) => (
              <ActivityRow key={`${item.kind}:${item.id}`} item={item} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const ACTIVE_ORDER: Record<string, number> = { submitted: 0, in_progress: 1, accepted: 2 };

/** Misiones activas: lo que hay que hacer hoy, con el siguiente paso de cada una. */
function ActiveQuests() {
  const data = useLiveQuery(async () => {
    const [active, available] = await Promise.all([
      db.quests.where('status').anyOf(['accepted', 'in_progress', 'submitted']).toArray(),
      db.quests.where('status').equals('available').count(),
    ]);
    active.sort(
      (a, b) =>
        ACTIVE_ORDER[a.status]! - ACTIVE_ORDER[b.status]! ||
        (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
    return { active, available };
  }, []);
  if (!data) return null;
  const { active, available } = data;
  return (
    <Panel
      title="Misiones activas"
      icon={Swords}
      action={
        <Link to="/quests" className="text-sm font-semibold text-arcane-300 hover:text-arcane-200">
          Ver tablero
        </Link>
      }
    >
      {active.length === 0 ? (
        <div className="text-sm text-ink-300">
          <p>No tienes misiones activas.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {available > 0 ? (
              <ButtonLink to="/quests?status=available" variant="secondary" size="sm">
                Ver disponibles ({available})
              </ButtonLink>
            ) : null}
            <ButtonLink to="/quests/new" variant="secondary" size="sm">
              Crear misión
            </ButtonLink>
          </div>
        </div>
      ) : (
        <ul className="-my-1 divide-y divide-arcane-400/10">
          {active.slice(0, 4).map((q) => {
            const next =
              q.status === 'submitted'
                ? { text: 'Pendiente de evaluar', tone: 'text-warn-300' }
                : q.status === 'in_progress'
                  ? { text: 'En curso · reúne la evidencia', tone: 'text-aether-300' }
                  : q.pausedAt
                    ? { text: 'En pausa', tone: 'text-ink-400' }
                    : { text: 'Por empezar', tone: 'text-arcane-200' };
            const deadline = q.deadline ? formatDeadline(q.deadline) : null;
            return (
              <li key={q.id}>
                <Link to={`/quests/${q.id}`} className="flex items-center gap-3 py-2.5">
                  <SkillBadge skillId={q.skillId} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink-50">{q.title}</span>
                    <span className="block truncate text-xs">
                      <span className={next.tone}>{next.text}</span>
                      {q.recurrence !== 'none' ? <span className="text-ink-400"> · {q.recurrence === 'daily' ? 'diaria' : 'semanal'}</span> : null}
                      {deadline ? <span className={deadline.tone === 'late' ? 'text-danger-300' : deadline.tone === 'soon' ? 'text-warn-300' : 'text-ink-400'}> · {deadline.text}</span> : null}
                    </span>
                  </span>
                  <span className="shrink-0 font-hud text-xs font-semibold text-aether-300">{q.xpReward} XP</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {active.length > 4 ? <p className="mt-2 text-xs text-ink-400">Y {active.length - 4} más en el tablero.</p> : null}
    </Panel>
  );
}

/** Acceso rápido al diario: una skill, un toque, un registro. */
function QuickJournal() {
  const rewarded = useTodayJournalRewards();
  const [open, setOpen] = useState(false);
  const [skillId, setSkillId] = useState<SkillId>('intelligence');
  const done = rewarded?.size ?? 0;
  return (
    <Panel
      title="Diario rápido"
      icon={NotebookPen}
      action={
        <span className="text-xs text-ink-400" title="Skills con la XP del diario de hoy obtenida">
          XP de hoy: {done}/8
        </span>
      }
    >
      <p className="mb-3 text-sm text-ink-300">¿Qué hiciste hoy? Elige la skill y regístralo en menos de un minuto.</p>
      <ul className="grid grid-cols-4 gap-2">
        {SKILL_LIST.map((s) => {
          const got = rewarded?.has(s.id) ?? false;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  setSkillId(s.id);
                  setOpen(true);
                }}
                aria-label={`${s.label}: registrar en el diario de ${s.name}${got ? ' (XP de hoy obtenida)' : ''}`}
                className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-arcane-400/15 bg-void-900/40 px-1 py-2.5 transition-colors hover:border-arcane-400/40 hover:bg-arcane-500/8"
              >
                <span className="relative">
                  <SkillBadge skillId={s.id} size="sm" />
                  {got ? (
                    <CircleCheck size={16} className="absolute -right-2 -top-2 rounded-full bg-void-900 text-success-400" aria-hidden />
                  ) : null}
                </span>
                <span className="w-full truncate text-center text-[0.6875rem] font-semibold text-ink-200">{s.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <LogFormSheet open={open} onClose={() => setOpen(false)} skillId={skillId} />
    </Panel>
  );
}

function StatTile({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <li className="first:rounded-l-xl last:rounded-r-xl">
      <Link to={to} className="block rounded-[inherit] px-2 py-2.5 transition-colors hover:bg-arcane-500/10">
        <span className="block text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-ink-400">{label}</span>
        <span className="mt-0.5 block text-xl font-semibold text-ink-50">{formatNumber(value)}</span>
      </Link>
    </li>
  );
}

function ModeBadge({ mode }: { mode: 'local' | 'remote' }) {
  return mode === 'local' ? (
    <span className="badge text-warn-300">Modo local</span>
  ) : (
    <span className="badge text-success-300">IA remota</span>
  );
}

function ActivityRow({ item }: { item: ActivityItem }) {
  if (item.kind === 'achievement') {
    return (
      <li className="flex items-center gap-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-gold-400/30 bg-gold-400/10 text-gold-300" aria-hidden>
          <Trophy size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-semibold text-ink-50">Logro: {item.title}</p>
          <p className="text-xs text-ink-400">{formatRelative(item.at)}</p>
        </div>
      </li>
    );
  }
  const passed = item.kind === 'log' || item.passed;
  const label =
    item.kind === 'log'
      ? `Registro · ${SKILLS[item.skillId].name}`
      : item.passed
        ? `Misión completada · ${Math.round(item.score)}/100`
        : `Evaluación no superada · ${Math.round(item.score)}/100`;
  const content = (
    <>
      {item.skillId ? (
        <SkillBadge skillId={item.skillId} size="sm" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-arcane-400/20 text-ink-300" aria-hidden>
          <ScrollText size={18} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.9375rem] font-semibold text-ink-50">{item.title}</p>
        <p className="flex items-center gap-1 text-xs text-ink-400">
          {item.kind === 'evaluation' ? (
            passed ? (
              <CircleCheck size={12} className="text-success-400" aria-hidden />
            ) : (
              <CircleX size={12} className="text-warn-400" aria-hidden />
            )
          ) : null}
          <span className="truncate">
            {label} · {formatRelative(item.at)}
          </span>
        </p>
      </div>
      {item.xp > 0 ? <span className="shrink-0 font-hud text-sm font-semibold text-aether-300">{formatXpGain(item.xp)}</span> : null}
    </>
  );
  const to = item.kind === 'log' ? `/skills/${item.skillId}?tab=historial` : `/quests/${item.questId}`;
  return (
    <li>
      <Link to={to} className={cn('-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-arcane-500/8')}>
        {content}
      </Link>
    </li>
  );
}
