import { Clock, Paperclip, Sparkles } from 'lucide-react';
import type { DailyLog } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { SkillBadge } from '@/components/game/SkillBadge';
import { formatDay, formatMinutes } from '@/lib/dates';
import { truncate } from '@/lib/text';

interface LogCardProps {
  log: DailyLog;
  xp: number;
  evidence: number;
  subSkillName?: string;
  /** Muestra el emblema de la skill (listas con varias skills). */
  showSkill?: boolean;
  onOpen: () => void;
}

/** Tarjeta compacta de un registro del diario; abre el detalle. */
export function LogCard({ log, xp, evidence, subSkillName, showSkill, onOpen }: LogCardProps) {
  const snippet = log.learning || log.description || log.reflection;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="holo-flat block w-full p-3 text-left transition-colors hover:border-arcane-400/40 hover:bg-arcane-500/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arcane-400"
    >
      <span className="flex items-start gap-3">
        {showSkill ? <SkillBadge skillId={log.skillId} size="sm" /> : null}
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-ink-400">
            {formatDay(log.date)}
            {showSkill ? ` · ${SKILLS[log.skillId].name}` : ''}
          </span>
          <span className="mt-0.5 line-clamp-2 block font-semibold text-ink-50">{log.activity}</span>
        </span>
        {xp > 0 ? (
          <span className="badge shrink-0 text-aether-300">
            <Sparkles size={12} aria-hidden /> +{xp} XP
          </span>
        ) : null}
      </span>
      {snippet ? <span className="mt-1.5 line-clamp-2 block text-sm text-ink-300">{truncate(snippet, 180)}</span> : null}
      {log.durationMin || subSkillName || evidence > 0 ? (
        <span className="mt-2 flex flex-wrap gap-1.5 text-xs text-ink-400">
          {log.durationMin ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-void-800/80 px-1.5 py-0.5">
              <Clock size={12} aria-hidden /> {formatMinutes(log.durationMin)}
            </span>
          ) : null}
          {subSkillName ? <span className="rounded-md bg-void-800/80 px-1.5 py-0.5">{subSkillName}</span> : null}
          {evidence > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-void-800/80 px-1.5 py-0.5">
              <Paperclip size={12} aria-hidden /> {evidence} evidencia{evidence === 1 ? '' : 's'}
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}
