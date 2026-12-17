import { useParams, useSearchParams } from 'react-router';
import { isSkillId, SKILLS } from '@/domain/skills';
import { useProgress } from '@/state/progress';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { SkillBadge } from '@/components/game/SkillBadge';
import { formatNumber } from '@/lib/format';
import NotFoundPage from '@/features/NotFoundPage';
import { SkillStatusTab } from './SkillStatusTab';

type TabId = 'estado';
const TABS: TabItem<TabId>[] = [{ id: 'estado', label: 'Estado' }];

export default function SkillDetailPage() {
  const { skillId } = useParams();
  const [params, setParams] = useSearchParams();
  const progress = useProgress();
  if (!isSkillId(skillId)) return <NotFoundPage />;
  if (!progress) return <LoadingScreen />;

  const skill = SKILLS[skillId];
  const p = progress.skills[skillId];
  const tab: TabId = TABS.some((t) => t.id === params.get('tab')) ? (params.get('tab') as TabId) : 'estado';
  const setTab = (id: TabId) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.set('tab', id);
    return next;
  }, { replace: true });

  return (
    <div className="page">
      <PageHeader back="/skills" kicker="[ SKILL STATUS ]" title={skill.name} subtitle={skill.tagline} />

      <section className="holo holo-system hud-corners mb-4 p-4" aria-label={`Estado de ${skill.name}`}>
        <div className="flex items-center gap-4">
          <SkillBadge skillId={skillId} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="font-hud text-sm font-semibold uppercase tracking-[0.14em] text-arcane-300">
              Nivel <span className="ml-1 text-3xl text-ink-50">{p.level.level}</span>
            </p>
            <p className="text-sm text-ink-300">
              {skill.label} · <span className="font-semibold text-ink-100">{formatNumber(p.xp)}</span> XP total
            </p>
          </div>
        </div>
        <ProgressBar
          className="mt-3"
          value={p.level.xpIntoLevel}
          max={p.level.isMax ? 1 : p.level.xpForNext}
          hue={skill.hue}
          label={`Progreso de ${skill.name} hacia el nivel ${p.level.level + 1}`}
          valueText={`${p.level.xpIntoLevel} de ${p.level.xpForNext} XP`}
        />
        <p className="mt-1.5 text-xs text-ink-400">
          {p.level.isMax
            ? 'Nivel máximo alcanzado.'
            : `${formatNumber(p.level.xpIntoLevel)} / ${formatNumber(p.level.xpForNext)} XP para el nivel ${p.level.level + 1}`}
        </p>
      </section>

      {TABS.length > 1 ? <Tabs items={TABS} value={tab} onChange={setTab} label={`Secciones de ${skill.name}`} panelId="skill-tabpanel" className="mb-4" /> : null}

      <div id="skill-tabpanel" role={TABS.length > 1 ? 'tabpanel' : undefined}>
        {tab === 'estado' ? <SkillStatusTab skillId={skillId} progress={progress} /> : null}
      </div>
    </div>
  );
}
