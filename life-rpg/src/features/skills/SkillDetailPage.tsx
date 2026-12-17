import { lazy, Suspense, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import type { DailyLog, SkillId } from '@/domain/schemas';
import { isSkillId, SKILLS } from '@/domain/skills';
import { useProgress } from '@/state/progress';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { InlineLoading, LoadingScreen } from '@/components/ui/LoadingScreen';
import { SkillBadge } from '@/components/game/SkillBadge';
import { LogDetailSheet } from '@/features/journal/LogDetailSheet';
import { LogFormSheet } from '@/features/journal/LogFormSheet';
import { useSkillJournal } from '@/features/journal/useJournal';
import { formatNumber } from '@/lib/format';
import NotFoundPage from '@/features/NotFoundPage';
import { SkillStatusTab } from './SkillStatusTab';
import { SkillJournalTab } from './SkillJournalTab';
import { SkillHistoryTab } from './SkillHistoryTab';
import { SkillInsightsTab } from './SkillInsightsTab';

// Las gráficas (Recharts) se cargan solo al abrir la pestaña.
const SkillAnalyticsTab = lazy(() => import('./SkillAnalyticsTab'));

type TabId = 'estado' | 'diario' | 'historial' | 'analisis' | 'insights';
const TAB_IDS: TabId[] = ['estado', 'diario', 'historial', 'analisis', 'insights'];

export default function SkillDetailPage() {
  const { skillId } = useParams();
  if (!isSkillId(skillId)) return <NotFoundPage />;
  return <SkillDetail key={skillId} skillId={skillId} />;
}

function SkillDetail({ skillId }: { skillId: SkillId }) {
  const [params, setParams] = useSearchParams();
  const progress = useProgress();
  const journal = useSkillJournal(skillId);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; log?: DailyLog; prompt?: string }>({ open: false });

  if (!progress) return <LoadingScreen />;

  const skill = SKILLS[skillId];
  const p = progress.skills[skillId];
  const requested = params.get('tab') as TabId | null;
  const tab: TabId = requested && TAB_IDS.includes(requested) ? requested : 'estado';
  const setTab = (id: TabId) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', id);
        return next;
      },
      { replace: true },
    );
  const tabs: TabItem<TabId>[] = [
    { id: 'estado', label: 'Estado' },
    { id: 'diario', label: 'Diario' },
    { id: 'historial', label: 'Historial', count: journal?.logs.length },
    { id: 'analisis', label: 'Análisis' },
    { id: 'insights', label: 'Insights' },
  ];

  const openNew = (prompt?: string) => setForm({ open: true, prompt });
  const openLog = (id: string) => setDetailId(id);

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

      <Tabs items={tabs} value={tab} onChange={setTab} label={`Secciones de ${skill.name}`} panelId="skill-tabpanel" className="mb-4" />

      <div id="skill-tabpanel" role="tabpanel" aria-label={tabs.find((t) => t.id === tab)?.label}>
        {tab === 'estado' ? (
          <SkillStatusTab skillId={skillId} progress={progress} />
        ) : !journal ? (
          <InlineLoading />
        ) : tab === 'diario' ? (
          <SkillJournalTab skillId={skillId} journal={journal} onNew={openNew} onOpen={openLog} onShowHistory={() => setTab('historial')} />
        ) : tab === 'historial' ? (
          <SkillHistoryTab skillId={skillId} journal={journal} onNew={() => openNew()} onOpen={openLog} />
        ) : tab === 'analisis' ? (
          <Suspense fallback={<InlineLoading label="Cargando análisis…" />}>
            <SkillAnalyticsTab skillId={skillId} journal={journal} onNew={() => openNew()} />
          </Suspense>
        ) : (
          <SkillInsightsTab skillId={skillId} journal={journal} onNew={openNew} onOpen={openLog} />
        )}
      </div>

      <LogDetailSheet
        logId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(log) => {
          setDetailId(null);
          setForm({ open: true, log });
        }}
      />
      <LogFormSheet
        open={form.open}
        onClose={() => setForm((prev) => ({ ...prev, open: false }))}
        skillId={skillId}
        log={form.log}
        prompt={form.prompt}
      />
    </div>
  );
}
