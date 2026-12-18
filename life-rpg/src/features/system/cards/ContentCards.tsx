import { useLiveQuery } from 'dexie-react-hooks';
import { BadgeCheck, CircleCheck, ExternalLink, Info, MessageCircleQuestionMark, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { db } from '@/db/db';
import type { QuestDraft } from '@/domain/questDraft';
import { SKILLS } from '@/domain/skills';
import { cn } from '@/lib/cn';
import { normalizeText } from '@/lib/text';
import { goalProgress } from '@/services/goalService';
import type { Resource } from '@/system/contract';
import type { HelpPayload, InsightsPayload, ProposalOrigin, QuestSuggestionsPayload, ResourcesPayload, SkillGapsPayload } from '@/system/payloads';
import { SkillBadge } from '@/components/game/SkillBadge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { DraftActions, useOpenQuestIndex } from '@/features/quests/DraftActions';
import { QuestDraftCard } from '@/features/quests/QuestDraftCard';

function DraftList({ drafts, origin }: { drafts: QuestDraft[]; origin: ProposalOrigin }) {
  const open = useOpenQuestIndex();
  return (
    <div className="space-y-2.5">
      {drafts.map((draft) => (
        <QuestDraftCard key={draft.title} draft={draft} actions={<DraftActions draft={draft} origin={origin} existing={open?.get(normalizeText(draft.title))} />} />
      ))}
    </div>
  );
}

export function SuggestionsCard({ payload }: { payload: QuestSuggestionsPayload }) {
  const exam = payload.drafts.some((d) => d.category === 'exam');
  return (
    <div className="mt-3 space-y-2.5">
      {exam ? (
        payload.verified ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-success-300">
            <BadgeCheck size={14} aria-hidden /> Banco verificado: respuestas revisadas a mano.
          </p>
        ) : payload.origin === 'system_ai' ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-warn-300">
            <TriangleAlert size={14} aria-hidden /> Preguntas generadas por IA: revisa las respuestas correctas antes de aceptarlo.
          </p>
        ) : null
      ) : null}
      <DraftList drafts={payload.drafts} origin={payload.origin} />
    </div>
  );
}

export function SkillGapsCard({ payload }: { payload: SkillGapsPayload }) {
  return (
    <div className="mt-3 space-y-3">
      <ul className="space-y-2">
        {payload.gaps.map((g) => (
          <li key={g.skillId}>
            <Link
              to={`/skills/${g.skillId}`}
              className="flex items-center gap-3 rounded-xl border border-arcane-400/15 bg-void-900/45 p-2.5 transition-colors hover:border-arcane-400/35"
            >
              <SkillBadge skillId={g.skillId} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block font-hud text-sm font-semibold tracking-[0.06em] text-ink-50">
                  {SKILLS[g.skillId].name} <span className="text-ink-400">· Nv. {g.level}</span>
                </span>
                <span className="block text-sm text-ink-300">{g.reason}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {payload.drafts.length ? <DraftList drafts={payload.drafts} origin={payload.origin} /> : null}
    </div>
  );
}

const TONES = {
  positive: { icon: CircleCheck, className: 'text-success-400', label: 'Fortaleza' },
  neutral: { icon: Info, className: 'text-arcane-300', label: 'Dato' },
  attention: { icon: TriangleAlert, className: 'text-warn-300', label: 'Atención' },
} as const;

export function InsightsCard({ payload }: { payload: InsightsPayload }) {
  const { analysis } = payload;
  return (
    <div className="mt-3 space-y-3">
      <ul className="space-y-2">
        {analysis.findings.map((f, i) => {
          const tone = TONES[f.tone];
          const Icon = tone.icon;
          return (
            <li key={i} className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-ink-200">
              <Icon size={18} className={cn('mt-0.5 shrink-0', tone.className)} aria-hidden />
              <p>
                <span className="sr-only">{tone.label}: </span>
                {f.text}
              </p>
            </li>
          );
        })}
      </ul>
      {analysis.questions.length ? (
        <div>
          <p className="hud-label mb-1.5 flex items-center gap-1.5">
            <MessageCircleQuestionMark size={14} aria-hidden className="text-aether-400" /> Para reflexionar
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-100">
            {analysis.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {analysis.drafts.length ? <DraftList drafts={analysis.drafts} origin={payload.origin} /> : null}
    </div>
  );
}

const KIND_LABELS: Record<Resource['kind'], string> = {
  curso: 'Curso',
  libro: 'Libro',
  herramienta: 'Herramienta',
  guia: 'Guía',
  video: 'Video',
  comunidad: 'Comunidad',
  practica: 'Práctica',
};

export function ResourcesCard({ payload }: { payload: ResourcesPayload }) {
  return (
    <ul className="mt-3 space-y-2">
      {payload.resources.map((r) => (
        <li key={`${r.title}${r.url ?? ''}`} className="rounded-xl border border-arcane-400/15 bg-void-900/45 p-3">
          <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-ink-400">
            <span className="text-mystic-300">{KIND_LABELS[r.kind]}</span>
            {r.skillId ? <span>· {SKILLS[r.skillId].name}</span> : null}
            {r.free ? <span className="text-success-300">· Gratis</span> : null}
          </div>
          {r.url ? (
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-arcane-200 underline decoration-arcane-400/40 underline-offset-2 hover:text-arcane-100"
            >
              {r.title} <ExternalLink size={14} aria-hidden />
              <span className="sr-only">(se abre en una pestaña nueva)</span>
            </a>
          ) : (
            <p className="mt-0.5 font-semibold text-ink-50">{r.title}</p>
          )}
          <p className="mt-1 text-sm text-ink-300">{r.description}</p>
        </li>
      ))}
    </ul>
  );
}

/** Lista en vivo de los objetivos del jugador. */
export function GoalListCard() {
  const data = useLiveQuery(async () => {
    const [goals, quests, evaluations] = await Promise.all([db.goals.orderBy('createdAt').reverse().toArray(), db.quests.toArray(), db.evaluations.toArray()]);
    const passed = new Set(evaluations.filter((e) => e.passed).map((e) => e.questId));
    return goals
      .filter((g) => g.status !== 'archived')
      .map((g) => ({ goal: g, progress: goalProgress(quests.filter((q) => q.goalId === g.id), passed) }));
  }, []);
  if (!data) return null;
  if (!data.length) {
    return <p className="mt-2 text-sm text-ink-300">Aún no tienes objetivos. Escribe uno abajo, por ejemplo: «Quiero aprender a programar en Python».</p>;
  }
  return (
    <ul className="mt-3 space-y-2">
      {data.map(({ goal, progress }) => (
        <li key={goal.id}>
          <Link to={`/quests/goals/${goal.id}`} className="block rounded-xl border border-arcane-400/15 bg-void-900/45 p-3 transition-colors hover:border-arcane-400/35">
            <span className="flex items-start justify-between gap-2">
              <span className="font-semibold text-ink-50">{goal.title}</span>
              <span className={cn('badge shrink-0', goal.status === 'completed' ? 'text-success-300' : 'text-aether-300')}>
                {goal.status === 'completed' ? 'Logrado' : `${progress.completed}/${progress.total}`}
              </span>
            </span>
            <ProgressBar value={progress.ratio} className="mt-2" label={`Progreso de ${goal.title}`} />
            <span className="mt-1.5 block text-xs text-ink-400">
              {progress.active} activas · {progress.available} disponibles · {goal.skillIds.map((id) => SKILLS[id].name).join(', ')}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const HELP_ITEMS: Array<{ title: string; example: string; local: boolean }> = [
  { title: 'Convertir un objetivo en un plan con misiones', example: 'Quiero mejorar mi inglés y alcanzar un nivel B2', local: true },
  { title: 'Ajustar el plan antes de aceptarlo', example: 'Hazlo más fácil y solo tengo 15 minutos al día', local: true },
  { title: 'Informe semanal con tus datos reales', example: 'Dame mi informe semanal', local: true },
  { title: 'Detectar skills con poca actividad', example: '¿Qué skills tengo descuidadas?', local: true },
  { title: 'Analizar tus diarios', example: 'Analiza mis diarios', local: true },
  { title: 'Desafíos prácticos', example: 'Dame un reto de finanzas', local: true },
  { title: 'Exámenes de bancos verificados o de repaso', example: 'Hazme un examen de historia', local: true },
  { title: 'Recursos para aprender', example: 'Recomiéndame recursos de programación', local: true },
  { title: 'Conversación libre y temas abiertos', example: '¿Cómo organizo mi semana de estudio?', local: false },
];

export function HelpCard({ payload, onExample }: { payload: HelpPayload; onExample: (text: string) => void }) {
  return (
    <ul className="mt-3 space-y-2">
      {HELP_ITEMS.map((item) => {
        const available = item.local || payload.mode === 'remote';
        return (
          <li key={item.title} className={cn('rounded-xl border border-arcane-400/15 bg-void-900/45 p-2.5', !available && 'opacity-60')}>
            <p className="text-sm font-semibold text-ink-100">
              {item.title}
              {!available ? <span className="font-normal text-ink-400"> · requiere un proveedor de IA</span> : null}
            </p>
            {available ? (
              <button type="button" onClick={() => onExample(item.example)} className="mt-1 text-left text-sm text-arcane-300 underline decoration-arcane-400/40 underline-offset-2 hover:text-arcane-200">
                «{item.example}»
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
