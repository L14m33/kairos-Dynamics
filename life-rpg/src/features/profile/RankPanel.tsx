import { CircleCheck, CircleDashed, Crown } from 'lucide-react';
import type { ProgressSnapshot } from '@/domain/progress';
import { evaluateRankRequirements, nextRank, RANK_INFO } from '@/domain/ranks';
import { SKILL_IDS } from '@/domain/schemas';
import type { PlayerStats } from '@/hooks/usePlayerStats';
import { Panel } from '@/components/ui/Panel';
import { RankEmblem } from '@/components/game/RankEmblem';
import { formatNumber } from '@/lib/format';

/** Rango actual y los hitos que faltan para optar a la siguiente Prueba de Rango. */
export function RankPanel({ progress, stats }: { progress: ProgressSnapshot; stats: PlayerStats }) {
  const info = RANK_INFO[progress.rank];
  const target = nextRank(progress.rank);
  const checks = target
    ? evaluateRankRequirements(target as Exclude<typeof target, 'E'>, {
        playerLevel: progress.player.level,
        skillLevels: SKILL_IDS.map((id) => progress.skills[id].level.level),
        completedQuests: stats.completedQuests,
        bossOrExamPassed: stats.bossOrExamPassed,
        activeDays: stats.activeDays,
      })
    : [];

  return (
    <Panel title="Rango" icon={Crown}>
      <div className="flex items-center gap-4">
        <RankEmblem rank={progress.rank} size="md" />
        <div className="min-w-0">
          <p className="font-hud text-lg font-semibold uppercase tracking-[0.08em] text-ink-50">
            Rango {progress.rank} · {info.title}
          </p>
          <p className="text-sm text-ink-300">{info.description}</p>
        </div>
      </div>
      {target ? (
        <div className="mt-4">
          <p className="hud-label">Hitos para la Prueba de Rango {target}</p>
          <ul className="mt-2 space-y-1.5">
            {checks.map((c) => (
              <li key={c.id} className="flex items-center gap-2.5 text-sm">
                {c.met ? (
                  <CircleCheck size={18} className="shrink-0 text-success-400" aria-label="Cumplido" />
                ) : (
                  <CircleDashed size={18} className="shrink-0 text-ink-500" aria-label="Pendiente" />
                )}
                <span className={c.met ? 'text-ink-200' : 'text-ink-300'}>{c.label}</span>
                <span className="ml-auto shrink-0 tabular-nums text-ink-400">
                  {formatNumber(Math.min(c.current, c.required))} / {formatNumber(c.required)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-400">
            El rango no se gana solo con XP: cuando cumplas todos los hitos, THE SYSTEM generará una Prueba de Rango que deberás superar con
            evidencia y evaluación.
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-gold-300">Alcanzaste el rango máximo.</p>
      )}
    </Panel>
  );
}
