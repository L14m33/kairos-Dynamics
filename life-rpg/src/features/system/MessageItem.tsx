import { memo } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { SystemMessage } from '@/domain/schemas';
import { cn } from '@/lib/cn';
import { formatRelative } from '@/lib/dates';
import {
  GoalProposalPayloadSchema,
  HelpPayloadSchema,
  InsightsPayloadSchema,
  QuestSuggestionsPayloadSchema,
  readPayload,
  ResourcesPayloadSchema,
  SkillGapsPayloadSchema,
  WeeklyReportPayloadSchema,
} from '@/system/payloads';
import { GoalListCard, HelpCard, InsightsCard, ResourcesCard, SkillGapsCard, SuggestionsCard } from './cards/ContentCards';
import { GoalProposalCard } from './cards/GoalProposalCard';
import { WeeklyReportCard } from './cards/WeeklyReportCard';

const FALLBACK_PREFIX = '[ MODO LOCAL ] No se pudo usar el proveedor remoto';

/** De dónde viene la respuesta: nunca se presenta como IA algo que no lo es. */
function SourceTag({ message }: { message: SystemMessage }) {
  switch (message.source) {
    case 'ai':
      return <span className="font-semibold text-success-300">{message.providerLabel ?? 'IA remota'}</span>;
    case 'local':
      return <span className="font-semibold text-warn-300">MODO LOCAL · reglas locales, sin IA</span>;
    case 'app':
      return <span className="font-semibold text-arcane-300">APP</span>;
    default:
      return null;
  }
}

function Body({ message, onExample }: { message: SystemMessage; onExample: (text: string) => void }) {
  switch (message.kind) {
    case 'goal_proposal': {
      const payload = readPayload(message, GoalProposalPayloadSchema);
      return payload ? <GoalProposalCard message={message} payload={payload} /> : null;
    }
    case 'weekly_report': {
      const payload = readPayload(message, WeeklyReportPayloadSchema);
      return payload ? <WeeklyReportCard payload={payload} /> : null;
    }
    case 'quest_suggestions': {
      const payload = readPayload(message, QuestSuggestionsPayloadSchema);
      return payload ? <SuggestionsCard payload={payload} /> : null;
    }
    case 'skill_gaps': {
      const payload = readPayload(message, SkillGapsPayloadSchema);
      return payload ? <SkillGapsCard payload={payload} /> : null;
    }
    case 'insights': {
      const payload = readPayload(message, InsightsPayloadSchema);
      return payload ? <InsightsCard payload={payload} /> : null;
    }
    case 'resources': {
      const payload = readPayload(message, ResourcesPayloadSchema);
      return payload ? <ResourcesCard payload={payload} /> : null;
    }
    case 'goal_list':
      return <GoalListCard />;
    case 'help': {
      const payload = readPayload(message, HelpPayloadSchema);
      return payload ? <HelpCard payload={payload} onExample={onExample} /> : null;
    }
    default:
      return null;
  }
}

export const MessageItem = memo(function MessageItem({ message, onExample }: { message: SystemMessage; onExample: (text: string) => void }) {
  if (message.role === 'user') {
    return (
      <li className="flex justify-end" data-message-id={message.id}>
        <p className="max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-md border border-arcane-400/30 bg-arcane-500/15 px-3.5 py-2.5 text-[0.9375rem] leading-relaxed text-ink-50">
          <span className="sr-only">Tú: </span>
          {message.text}
        </p>
      </li>
    );
  }

  const fallback = message.text.startsWith(FALLBACK_PREFIX);
  const [notice, ...rest] = fallback ? message.text.split('\n\n') : [];
  const text = fallback ? rest.join('\n\n') : message.text;
  const compact = message.kind === 'notification';

  return (
    <li data-message-id={message.id}>
      <article className={cn('holo-flat', compact ? 'border-l-2 border-l-aether-400/60 px-3.5 py-2.5' : 'p-3.5')} aria-label={message.banner ? `THE SYSTEM: ${message.banner}` : 'Mensaje de THE SYSTEM'}>
        {message.banner ? <p className="system-banner text-xs">[ {message.banner} ]</p> : null}
        {fallback && notice ? (
          <p className="mt-2 flex gap-2 rounded-lg border border-warn-400/30 bg-warn-400/8 px-2.5 py-2 text-sm text-warn-300">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>{notice}</span>
          </p>
        ) : null}
        {text ? <p className={cn('whitespace-pre-line break-words leading-relaxed text-ink-100', compact ? 'mt-1 text-sm' : 'mt-1.5 text-[0.9375rem]')}>{text}</p> : null}
        <Body message={message} onExample={onExample} />
        <footer className="mt-2.5 flex flex-wrap items-center gap-x-2 text-[0.6875rem] uppercase tracking-[0.06em] text-ink-500">
          <SourceTag message={message} />
          <span aria-hidden>·</span>
          <time dateTime={message.createdAt} className="normal-case tracking-normal">
            {formatRelative(message.createdAt)}
          </time>
        </footer>
      </article>
    </li>
  );
});
