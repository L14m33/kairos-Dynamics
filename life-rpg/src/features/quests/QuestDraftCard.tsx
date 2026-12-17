import type { ReactNode } from 'react';
import { Clock, ListChecks, Paperclip, Sparkles } from 'lucide-react';
import { computeQuestXp } from '@/domain/progression';
import type { QuestDraft } from '@/domain/questDraft';
import { CATEGORY_INFO, DIFFICULTY_LABELS, EVALUATION_METHOD_LABELS, REQUIREMENT_KIND_LABELS } from '@/domain/questLabels';
import { SKILLS } from '@/domain/skills';
import { SkillBadge } from '@/components/game/SkillBadge';
import { formatMinutes } from '@/lib/dates';

interface QuestDraftCardProps {
  draft: QuestDraft;
  /** Botones de acción (aceptar, editar, rechazar…). */
  actions?: ReactNode;
  /** Muestra criterios y evidencias (vista ampliada). */
  detailed?: boolean;
}

/** Propuesta de misión (de THE SYSTEM o de los insights) antes de convertirse en misión. */
export function QuestDraftCard({ draft, actions, detailed = true }: QuestDraftCardProps) {
  const xp = computeQuestXp(draft);
  const category = CATEGORY_INFO[draft.category];
  return (
    <article className="holo-flat p-3.5" aria-label={`Propuesta: ${draft.title}`}>
      <div className="flex items-start gap-3">
        <SkillBadge skillId={draft.skillId} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-hud text-xs font-semibold uppercase tracking-[0.14em] text-mystic-300">
            {category.name} · Dificultad {draft.difficulty}
          </p>
          <h3 className="mt-0.5 font-semibold leading-snug text-ink-50">{draft.title}</h3>
        </div>
        <span className="badge shrink-0 text-aether-300" title="XP máxima al aprobar la evaluación">
          <Sparkles size={12} aria-hidden /> {xp} XP
        </span>
      </div>
      <p className="mt-2 text-sm text-ink-200">{draft.objective}</p>
      {detailed && draft.description ? <p className="mt-1.5 text-sm text-ink-400">{draft.description}</p> : null}
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-400">
        <span>{SKILLS[draft.skillId].name}{draft.subSkillName ? ` · ${draft.subSkillName}` : ''}</span>
        <span className="inline-flex items-center gap-1">
          <Clock size={12} aria-hidden /> {formatMinutes(draft.estimatedMinutes)}
        </span>
        <span>{DIFFICULTY_LABELS[draft.difficulty]}</span>
        <span>Evaluación: {EVALUATION_METHOD_LABELS[draft.evaluationMethod]}</span>
        {draft.deadlineDays ? <span>Plazo: {draft.deadlineDays} días</span> : null}
      </p>
      {detailed ? (
        <div className="mt-3 space-y-2.5 text-sm">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">
              <ListChecks size={14} aria-hidden /> Criterios de evaluación
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-200">
              {draft.criteria.map((c, i) => (
                <li key={i}>
                  {c.text}
                  {c.required ? <span className="text-xs text-warn-300"> · obligatorio</span> : null}
                </li>
              ))}
            </ul>
          </div>
          {draft.evidenceRequirements.length > 0 ? (
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">
                <Paperclip size={14} aria-hidden /> Evidencia requerida
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-200">
                {draft.evidenceRequirements.map((r, i) => (
                  <li key={i}>
                    {REQUIREMENT_KIND_LABELS[r.kind]}: {r.description}
                    {r.minChars ? <span className="text-xs text-ink-400"> · mínimo {r.minChars} caracteres</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {draft.assessment ? (
            <p className="text-xs text-ink-400">Incluye {draft.assessment.questions.length} preguntas de evaluación.</p>
          ) : null}
        </div>
      ) : null}
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </article>
  );
}
