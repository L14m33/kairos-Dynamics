import { PageHeader } from '@/components/layout/PageHeader';
import { Panel } from '@/components/ui/Panel';

export default function ProfilePage() {
  return (
    <div className="page">
      <PageHeader kicker="[ PLAYER PROFILE ]" title="Profile" />
      <Panel title="Sección en construcción" corners>
        <p className="text-ink-300">Esta pantalla se implementa en las siguientes fases.</p>
      </Panel>
    </div>
  );
}
