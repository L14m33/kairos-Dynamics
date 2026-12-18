import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Gem } from 'lucide-react';
import { db } from '@/db/db';
import { SKILL_IDS, type SkillId } from '@/domain/schemas';
import { SKILL_LIST } from '@/domain/skills';
import { PROGRESSION } from '@/domain/progression';
import { useProgress } from '@/state/progress';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { SkillBadge } from '@/components/game/SkillBadge';
import { formatNumber, plural } from '@/lib/format';

const ACTIVE = ['accepted', 'in_progress', 'submitted'] as const;

export default function SkillsPage() {
  const progress = useProgress();
  const counts = useLiveQuery(async () => {
    const [logs, quests] = await Promise.all([db.dailyLogs.toArray(), db.quests.where('status').anyOf([...ACTIVE]).toArray()]);
    const out = Object.fromEntries(SKILL_IDS.map((id) => [id, { logs: 0, quests: 0 }])) as Record<SkillId, { logs: number; quests: number }>;
    for (const l of logs) out[l.skillId].logs += 1;
    for (const q of quests) out[q.skillId].quests += 1;
    return out;
  }, []);

  if (!progress) return <LoadingScreen />;
  const sp = progress.skillPoints;

  return (
    <div className="page">
      <PageHeader kicker="[ SKILL MATRIX ]" title="Skills" subtitle="Tus ocho estadísticas, cada una con su diario, historial, análisis y misiones." />

      <section className="holo holo-system mb-4 flex items-center gap-3 p-4" aria-label="Skill Points">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-mystic-400/40 bg-mystic-500/15 text-mystic-300" aria-hidden>
          <Gem size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-hud text-sm font-semibold uppercase tracking-[0.12em] text-ink-100">
            {formatNumber(sp.available)} Skill Point{sp.available === 1 ? '' : 's'} disponible{sp.available === 1 ? '' : 's'}
          </p>
          <p className="text-sm text-ink-400">
            Ganas {PROGRESSION.skillPointsPerPlayerLevel} por nivel general, {PROGRESSION.skillPointsPerSkillLevel} por nivel de skill y algunos con logros.
            Inviértelos en subhabilidades.
          </p>
        </div>
      </section>

      <ul className="grid gap-3 sm:grid-cols-2">
        {SKILL_LIST.map((skill) => {
          const p = progress.skills[skill.id];
          const c = counts?.[skill.id];
          return (
            <li key={skill.id}>
              <Link to={`/skills/${skill.id}`} className="holo block p-4 transition-colors hover:border-arcane-400/40">
                <div className="flex items-center gap-3">
                  <SkillBadge skillId={skill.id} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-hud text-base font-semibold tracking-[0.08em] text-ink-50">{skill.name}</span>
                      <span className="shrink-0 font-hud text-sm font-semibold text-ink-100">Nv {p.level.level}</span>
                    </p>
                    <p className="truncate text-sm text-ink-400">{skill.label}</p>
                  </div>
                  <ChevronRight size={18} className="shrink-0 text-ink-500" aria-hidden />
                </div>
                <ProgressBar
                  className="mt-3"
                  size="sm"
                  value={p.level.xpIntoLevel}
                  max={p.level.isMax ? 1 : p.level.xpForNext}
                  label={`Progreso de ${skill.name}`}
                  valueText={`${p.level.xpIntoLevel} de ${p.level.xpForNext} XP`}
                />
                <p className="mt-2 flex justify-between gap-2 text-xs text-ink-400">
                  <span>{c ? `${plural(c.logs, 'registro', 'registros')} · ${plural(c.quests, 'misión activa', 'misiones activas')}` : '—'}</span>
                  <span className="tabular-nums">{formatNumber(p.xp)} XP</span>
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
