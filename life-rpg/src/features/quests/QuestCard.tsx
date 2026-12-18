import { Link } from 'react-router';
import { CalendarDays, Clock, Repeat, Sparkles, Target } from 'lucide-react';
import { CATEGORY_INFO, STATUS_INFO } from '@/domain/questLabels';
import type { Quest, QuestStatus } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { SkillBadge } from '@/components/game/SkillBadge';
import { cn } from '@/lib/cn';
import { formatDeadline, formatMinutes } from '@/lib/dates';

const STATUS_TONE: Record<QuestStatus, string> = {
  available: 'border-mystic-400/40 text-mystic-200',
  accepted: 'border-arcane-400/40 text-arcane-200',
  in_progress: 'border-aether-400/50 text-aether-300',
  submitted: 'border-warn-400/50 text-warn-300',
  completed: 'border-success-400/50 text-success-300',
  rejected: 'border-danger-400/40 text-danger-300',
  archived: 'border-ink-500/40 text-ink-400',
};

/** Estado de la misión con su nombre de juego (en inglés) y la etiqueta en español para lectores de pantalla. */
export function QuestStatusBadge({ quest, className }: { quest: Pick<Quest, 'status' | 'pausedAt'>; className?: string }) {
  const info = STATUS_INFO[quest.status];
  const paused = quest.status === 'accepted' && !!quest.pausedAt;
  return (
    <span className={cn('badge font-hud tracking-[0.12em]', STATUS_TONE[quest.status], className)} title={info.label}>
      <span aria-hidden>{paused ? 'PAUSED' : info.name}</span>
      <span className="sr-only">Estado: {paused ? 'pausada' : info.label.toLowerCase()}</span>
    </span>
  );
}

export const RECURRENCE_LABEL = { none: '', daily: 'Diaria', weekly: 'Semanal' } as const;

export function DeadlineText({ deadline, className }: { deadline: string; className?: string }) {
  const d = formatDeadline(deadline);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1',
        d.tone === 'late' ? 'text-danger-300' : d.tone === 'soon' ? 'text-warn-300' : 'text-ink-400',
        className,
      )}
    >
      <CalendarDays size={12} aria-hidden /> {d.text}
    </span>
  );
}

interface QuestCardProps {
  quest: Quest;
  goalTitle?: string;
  /** Recurrente que ya se completó en algún ciclo. */
  completedBefore?: boolean;
}

/** Tarjeta de misión para listas: lleva al detalle. */
export function QuestCard({ quest, goalTitle, completedBefore }: QuestCardProps) {
  const category = CATEGORY_INFO[quest.category];
  const open = quest.status !== 'completed' && quest.status !== 'archived' && quest.status !== 'rejected';
  return (
    <Link
      to={`/quests/${quest.id}`}
      className="holo-flat block p-3.5 transition-colors hover:border-arcane-400/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aether-400"
    >
      <div className="flex items-start gap-3">
        <SkillBadge skillId={quest.skillId} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-hud text-xs font-semibold uppercase tracking-[0.14em] text-mystic-300">
            {quest.rankTrial ? <span className="text-gold-300">Prueba de Rango {quest.rankTrial} · </span> : null}
            {category.name} · Dificultad {quest.difficulty}
          </p>
          <h3 className="mt-0.5 font-semibold leading-snug text-ink-50">{quest.title}</h3>
        </div>
        <span className="badge shrink-0 text-aether-300" title="XP máxima al aprobar la evaluación">
          <Sparkles size={12} aria-hidden /> {quest.xpReward} XP
        </span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-ink-300">{quest.objective}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-400">
        <QuestStatusBadge quest={quest} />
        <span>{SKILLS[quest.skillId].name}</span>
        <span className="inline-flex items-center gap-1">
          <Clock size={12} aria-hidden /> {formatMinutes(quest.estimatedMinutes)}
        </span>
        {quest.recurrence !== 'none' ? (
          <span className="inline-flex items-center gap-1 text-arcane-200">
            <Repeat size={12} aria-hidden /> {RECURRENCE_LABEL[quest.recurrence]}
            {completedBefore ? ' · ya completada en un ciclo' : ''}
          </span>
        ) : null}
        {quest.deadline && open ? <DeadlineText deadline={quest.deadline} /> : null}
        {goalTitle ? (
          <span className="inline-flex min-w-0 items-center gap-1">
            <Target size={12} aria-hidden /> <span className="truncate">{goalTitle}</span>
          </span>
        ) : null}
      </div>
    </Link>
  );
}
