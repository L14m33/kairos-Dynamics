import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import type { ProgressSnapshot } from '@/domain/progress';
import { SKILL_LIST } from '@/domain/skills';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatNumber } from '@/lib/format';
import { SkillBadge } from './SkillBadge';

/**
 * Las 8 estadísticas como lista de medidores: nombre, nivel, barra y cifra
 * por fila, con las barras alineadas. Cada fila abre la skill.
 */
export function SkillMeterList({ progress }: { progress: ProgressSnapshot }) {
  return (
    <ul className="-my-1 divide-y divide-arcane-400/10">
      {SKILL_LIST.map((skill) => {
        const p = progress.skills[skill.id];
        const lvl = p.level;
        return (
          <li key={skill.id}>
            <Link
              to={`/skills/${skill.id}`}
              className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-arcane-500/8 focus-visible:bg-arcane-500/8"
            >
              <SkillBadge skillId={skill.id} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-hud text-[0.9375rem] font-semibold tracking-[0.08em] text-ink-50">{skill.name}</span>
                  <span className="shrink-0 font-hud text-sm font-semibold text-ink-100">Nv {lvl.level}</span>
                </span>
                <ProgressBar
                  className="mt-1.5"
                  size="sm"
                  value={lvl.xpIntoLevel}
                  max={lvl.isMax ? 1 : lvl.xpForNext}
                  label={`Progreso de ${skill.name} hacia el nivel ${lvl.level + 1}`}
                  valueText={lvl.isMax ? 'Nivel máximo' : `${lvl.xpIntoLevel} de ${lvl.xpForNext} XP`}
                />
                <span className="mt-1 flex justify-between text-xs text-ink-400">
                  <span>{skill.label}</span>
                  <span className="tabular-nums">
                    {lvl.isMax ? 'Nivel máximo' : `${formatNumber(lvl.xpIntoLevel)} / ${formatNumber(lvl.xpForNext)} XP`}
                  </span>
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-500" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
