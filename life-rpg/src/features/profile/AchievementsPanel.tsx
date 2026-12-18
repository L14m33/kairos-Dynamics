import { useState } from 'react';
import { Lock, Trophy } from 'lucide-react';
import { ACHIEVEMENTS, type AchievementDef, type AchievementStats } from '@/domain/achievements';
import type { AchievementUnlock } from '@/domain/schemas';
import { Panel } from '@/components/ui/Panel';
import { Sheet } from '@/components/ui/Sheet';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ACHIEVEMENT_ICONS } from '@/components/game/achievementIcons';
import { formatLongDate } from '@/lib/dates';
import { cn } from '@/lib/cn';

interface AchievementsPanelProps {
  unlocks: AchievementUnlock[];
  stats?: AchievementStats;
}

/** Galería de logros: desbloqueados con su fecha y bloqueados con su condición. */
export function AchievementsPanel({ unlocks, stats }: AchievementsPanelProps) {
  const [selected, setSelected] = useState<AchievementDef | null>(null);
  const unlockedAt = new Map(unlocks.map((u) => [u.id, u.unlockedAt]));
  const sorted = [...ACHIEVEMENTS].sort((a, b) => Number(unlockedAt.has(b.id)) - Number(unlockedAt.has(a.id)));

  return (
    <Panel
      title="Logros"
      icon={Trophy}
      action={
        <span className="font-hud text-sm font-semibold text-ink-200">
          {unlockedAt.size} / {ACHIEVEMENTS.length}
        </span>
      }
    >
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {sorted.map((a) => {
          const Icon = ACHIEVEMENT_ICONS[a.icon];
          const done = unlockedAt.has(a.id);
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => setSelected(a)}
                className={cn(
                  'flex h-full min-h-24 w-full flex-col items-center justify-start gap-1.5 rounded-xl border p-2 text-center transition-colors',
                  done
                    ? 'border-gold-400/35 bg-gradient-to-b from-gold-400/12 to-transparent hover:border-gold-400/60'
                    : 'border-arcane-400/12 bg-void-900/40 hover:border-arcane-400/30',
                )}
                aria-label={`${a.name}: ${done ? 'desbloqueado' : 'bloqueado'}`}
              >
                <span className={cn('relative grid size-10 place-items-center rounded-lg', done ? 'text-gold-300' : 'text-ink-500')} aria-hidden>
                  <Icon size={22} />
                  {!done ? <Lock size={12} className="absolute -bottom-0.5 -right-0.5 text-ink-400" /> : null}
                </span>
                <span className={cn('text-xs font-semibold leading-tight', done ? 'text-ink-100' : 'text-ink-400')}>{a.name}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <Sheet open={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? ''}>
        {selected ? <AchievementDetail def={selected} unlockedAt={unlockedAt.get(selected.id)} stats={stats} /> : null}
      </Sheet>
    </Panel>
  );
}

function AchievementDetail({ def, unlockedAt, stats }: { def: AchievementDef; unlockedAt?: string; stats?: AchievementStats }) {
  const Icon = ACHIEVEMENT_ICONS[def.icon];
  const prog = stats && def.progress ? def.progress(stats) : undefined;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <span
          className={cn(
            'grid size-16 shrink-0 place-items-center rounded-2xl border',
            unlockedAt ? 'border-gold-400/50 bg-gold-400/12 text-gold-300 shadow-[0_0_24px_-6px_rgb(255_210_122/0.7)]' : 'border-arcane-400/20 text-ink-500',
          )}
          aria-hidden
        >
          <Icon size={30} />
        </span>
        <div>
          <p className="text-[0.95rem] text-ink-200">{def.description}</p>
          <p className={cn('mt-1 text-sm font-semibold', unlockedAt ? 'text-gold-300' : 'text-ink-400')}>
            {unlockedAt ? `Desbloqueado el ${formatLongDate(unlockedAt)}` : 'Bloqueado'}
          </p>
        </div>
      </div>
      <div className="holo-flat p-3">
        <p className="hud-label">Condición</p>
        <p className="mt-1 text-[0.9375rem] text-ink-100">{def.condition}</p>
        {prog && !unlockedAt ? (
          <div className="mt-3">
            <ProgressBar size="sm" value={Math.min(prog.current, prog.target)} max={prog.target} label={`Progreso de ${def.name}`} valueText={`${prog.current} de ${prog.target}`} />
            <p className="mt-1 text-xs text-ink-400">
              {Math.min(prog.current, prog.target)} / {prog.target}
            </p>
          </div>
        ) : null}
      </div>
      <p className="text-sm text-ink-300">
        Recompensa: {def.skillPoints ? `${def.skillPoints} Skill Point${def.skillPoints > 1 ? 's' : ''}` : 'reconocimiento en tu perfil'}.
      </p>
    </div>
  );
}
