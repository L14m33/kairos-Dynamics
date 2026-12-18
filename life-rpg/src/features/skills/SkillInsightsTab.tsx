import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleCheck, ExternalLink, Info, Lightbulb, MessageCircleQuestionMark, Pencil, Plus, ScanSearch, ScrollText, TriangleAlert } from 'lucide-react';
import { db } from '@/db/db';
import type { QuestDraft } from '@/domain/questDraft';
import { createQuestFromDraft } from '@/services/questService';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { normalizeText } from '@/lib/text';
import { buildSkillInsights, type InsightPattern } from '@/domain/insights';
import type { SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { Panel } from '@/components/ui/Panel';
import { Button, ButtonLink } from '@/components/ui/Button';
import { QuestDraftCard } from '@/features/quests/QuestDraftCard';
import type { SkillJournal } from '@/features/journal/useJournal';
import { formatShortDate, toLocalDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';

interface SkillInsightsTabProps {
  skillId: SkillId;
  journal: SkillJournal;
  onNew: (prompt?: string) => void;
  onOpen: (logId: string) => void;
}

const TONES: Record<InsightPattern['tone'], { icon: typeof Info; className: string; label: string }> = {
  positive: { icon: CircleCheck, className: 'text-success-400', label: 'Fortaleza' },
  neutral: { icon: Info, className: 'text-arcane-300', label: 'Dato' },
  attention: { icon: TriangleAlert, className: 'text-warn-300', label: 'Atención' },
};

/** E. SYSTEM INSIGHTS: análisis local por reglas de los registros de la skill. */
/** Añade una sugerencia al tablero (validada por esquema) o la abre en el editor para personalizarla. */
function SuggestionActions({ draft, existing }: { draft: QuestDraft; existing?: string }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (existing) {
    return (
      <ButtonLink to={`/quests/${existing}`} size="sm" variant="secondary" icon={ExternalLink}>
        Ya está en tu tablero
      </ButtonLink>
    );
  }
  const add = async () => {
    setBusy(true);
    try {
      const { quest } = await createQuestFromDraft(draft, { origin: 'system_local', announce: true });
      toast.push({ tone: 'system', title: '[ QUEST GENERATED ]', message: `«${quest.title}» está disponible en tu tablero.` });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo añadir la misión', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" variant="primary" icon={Plus} loading={busy} onClick={add}>
        Añadir al tablero
      </Button>
      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => navigate('/quests/new', { state: { draft } })}>
        Personalizar
      </Button>
    </>
  );
}

export function SkillInsightsTab({ skillId, journal, onNew, onOpen }: SkillInsightsTabProps) {
  const openByTitle = useLiveQuery(async () => {
    const quests = await db.quests.where('skillId').equals(skillId).toArray();
    return new Map(quests.filter((q) => q.status !== 'archived' && q.status !== 'rejected').map((q) => [normalizeText(q.title), q.id]));
  }, [skillId]);
  const skill = SKILLS[skillId];
  const insights = useMemo(
    () => buildSkillInsights({ skill, logs: journal.logs, subSkills: journal.subSkills, today: toLocalDateKey() }),
    [skill, journal.logs, journal.subSkills],
  );

  return (
    <div className="space-y-4">
      <Panel variant="system" corners>
        <p className="system-banner text-xs">[ SYSTEM INSIGHTS ]</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-100">
          {insights.analyzed > 0
            ? `Análisis de ${insights.analyzed} registro${insights.analyzed === 1 ? '' : 's'} de ${skill.name}.`
            : `Sin registros que analizar en ${skill.name}.`}
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-400">
          <ScanSearch size={14} aria-hidden /> Modo local: reglas deterministas en tu dispositivo. No es IA y tus datos no salen de aquí.
        </p>
      </Panel>

      <Panel title="Patrones detectados" icon={ScanSearch}>
        <ul className="space-y-2.5">
          {insights.patterns.map((p) => {
            const tone = TONES[p.tone];
            const Icon = tone.icon;
            return (
              <li key={p.id} className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-ink-200">
                <Icon size={18} className={cn('mt-0.5 shrink-0', tone.className)} aria-hidden />
                <p>
                  <span className="sr-only">{tone.label}: </span>
                  {p.text}
                </p>
              </li>
            );
          })}
        </ul>
      </Panel>

      {insights.learnings.length > 0 ? (
        <Panel title="Aprendizajes registrados" icon={Lightbulb}>
          <ul className="space-y-2">
            {insights.learnings.map((l) => (
              <li key={l.logId}>
                <button
                  type="button"
                  onClick={() => onOpen(l.logId)}
                  className="block w-full rounded-xl border border-arcane-400/15 bg-void-900/40 p-3 text-left transition-colors hover:border-arcane-400/35"
                >
                  <span className="block text-xs text-ink-400">
                    {formatShortDate(l.date)} · {l.activity}
                  </span>
                  <span className="mt-1 block text-sm text-ink-100">{l.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel title="Preguntas de reflexión" icon={MessageCircleQuestionMark}>
        <ul className="space-y-3">
          {insights.questions.map((q) => (
            <li key={q} className="flex flex-col gap-2 border-b border-arcane-400/10 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[0.9375rem] text-ink-100">{q}</p>
              <Button variant="secondary" size="sm" className="shrink-0 self-start sm:self-auto" onClick={() => onNew(q)}>
                Responder
              </Button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Misiones sugeridas" icon={ScrollText}>
        <p className="mb-3 text-sm text-ink-400">Propuestas basadas en tus registros. La XP solo se otorga al aprobar su evaluación con evidencia.</p>
        <div className="space-y-3">
          {insights.suggestions.map((draft) => (
            <QuestDraftCard key={draft.title} draft={draft} actions={<SuggestionActions draft={draft} existing={openByTitle?.get(normalizeText(draft.title))} />} />
          ))}
        </div>
      </Panel>
    </div>
  );
}
