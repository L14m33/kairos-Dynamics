import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { History, Pencil } from 'lucide-react';
import { db } from '@/db/db';
import { usePlayer, useSettings } from '@/hooks/useData';
import { usePlayerStats } from '@/hooks/usePlayerStats';
import { useProgress } from '@/state/progress';
import { computeAchievementStats } from '@/services/achievementService';
import { RANK_INFO } from '@/domain/ranks';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { formatLongDate } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { EditProfileSheet } from './EditProfileSheet';
import { RankPanel } from './RankPanel';
import { AchievementsPanel } from './AchievementsPanel';
import { PreferencesPanel } from './PreferencesPanel';
import { SystemSettingsPanel } from './SystemSettingsPanel';
import { DataPanel } from './DataPanel';

export default function ProfilePage() {
  const player = usePlayer();
  const progress = useProgress();
  const settings = useSettings();
  const stats = usePlayerStats();
  const unlocks = useLiveQuery(() => db.achievements.toArray(), []);
  const achievementStats = useLiveQuery(computeAchievementStats, []);
  const [editing, setEditing] = useState(false);
  const location = useLocation();
  const ready = !!(player && progress && stats && unlocks);
  const focus = (location.state as { focus?: string } | null)?.focus;

  // Desde THE SYSTEM («Configurar»): llevar al panel de configuración.
  useEffect(() => {
    if (!ready || focus !== 'system') return;
    const id = requestAnimationFrame(() => document.getElementById('system-settings')?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(id);
  }, [ready, focus, location.key]);

  if (!player || !progress || !stats || !unlocks) return <LoadingScreen />;

  return (
    <div className="page space-y-4">
      <PageHeader kicker="[ PLAYER PROFILE ]" title="Profile" />

      <section className="holo holo-system hud-corners p-4" aria-label="Jugador">
        <div className="flex items-center gap-4">
          <PlayerAvatar avatar={player.avatar} name={player.name} size="xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-hud text-xl font-semibold uppercase tracking-[0.06em] text-ink-50">{player.name}</p>
            {player.title ? <p className="truncate text-sm text-ink-300">{player.title}</p> : null}
            <p className="mt-1 text-xs text-ink-400">Despertó el {formatLongDate(player.createdAt)}</p>
            <Button variant="secondary" size="sm" icon={Pencil} className="mt-2" onClick={() => setEditing(true)}>
              Editar perfil
            </Button>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Nivel" value={String(progress.player.level)} />
          <Stat label="Rango" value={`${progress.rank} · ${RANK_INFO[progress.rank].title}`} />
          <Stat label="XP total" value={formatNumber(progress.totalXp)} />
          <Stat label="Skill Points" value={`${progress.skillPoints.available} / ${progress.skillPoints.earned}`} hint="disponibles / ganados" />
        </dl>
        <ButtonLink to="/profile/history" variant="secondary" block icon={History} className="mt-3">
          Historial de XP
        </ButtonLink>
      </section>

      <RankPanel progress={progress} />
      <AchievementsPanel unlocks={unlocks} stats={achievementStats} />
      <SystemSettingsPanel key={settings.createdAt} settings={settings} />
      <PreferencesPanel settings={settings} />
      <DataPanel />

      <EditProfileSheet open={editing} onClose={() => setEditing(false)} player={player} />
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-arcane-400/15 bg-void-950/40 px-3 py-2">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold text-ink-50">{value}</dd>
      {hint ? <dd className="text-[0.6875rem] text-ink-500">{hint}</dd> : null}
    </div>
  );
}
