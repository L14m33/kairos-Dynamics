import { PageHeader } from '@/components/layout/PageHeader';
import { Panel } from '@/components/ui/Panel';

export default function QuestsPage() {
  return (
    <div className="page">
      <PageHeader kicker="[ QUEST BOARD ]" title="Quests" />
      <Panel title="Sección en construcción" corners>
        <p className="text-ink-300">Esta pantalla se implementa en las siguientes fases.</p>
      </Panel>
    </div>
  );
}
