import { useState } from 'react';
import { Check, ChevronDown, CircleAlert, ExternalLink, Info, Sparkles, X } from 'lucide-react';
import { computeQuestXp } from '@/domain/progression';
import { CATEGORY_INFO } from '@/domain/questLabels';
import type { SystemMessage } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { acceptGoalProposal, dismissProposal } from '@/services/systemService';
import type { GoalProposalPayload } from '@/system/payloads';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useCelebrate } from '@/hooks/useCelebrate';
import { QuestDraftCard } from '@/features/quests/QuestDraftCard';

const STATUS: Record<GoalProposalPayload['status'], { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'text-aether-300' },
  accepted: { label: 'Aceptado', className: 'text-success-300' },
  dismissed: { label: 'Descartado', className: 'text-ink-400' },
  superseded: { label: 'Reemplazado', className: 'text-ink-400' },
};

function horizon(days?: number): string | null {
  if (!days) return null;
  if (days < 60) return `~${Math.max(1, Math.round(days / 7))} semanas`;
  const months = Math.round(days / 30);
  return `~${months} ${months === 1 ? 'mes' : 'meses'}`;
}

/** Plan propuesto por THE SYSTEM: el jugador elige qué misiones acepta. Nada se crea sin su confirmación. */
export function GoalProposalCard({ message, payload }: { message: SystemMessage; payload: GoalProposalPayload }) {
  const { plan, status } = payload;
  const pending = status === 'pending';
  const toast = useToast();
  const celebrate = useCelebrate();
  const [include, setInclude] = useState<Set<number>>(() => new Set(plan.quests.map((_, i) => i)));
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);

  const chosen = plan.quests.filter((_, i) => include.has(i));
  const activeNow = chosen.filter((q) => (q.phase ?? 0) <= 1).length;
  const xp = chosen.reduce((sum, q) => sum + computeQuestXp(q), 0);

  const toggle = (i: number) =>
    setInclude((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const accept = async () => {
    setBusy('accept');
    try {
      const result = await acceptGoalProposal(message.id, [...include]);
      toast.push({ tone: 'system', title: '[ QUEST GENERATED ]', message: `${result.questIds.length} misiones añadidas a tu tablero.` });
      celebrate(result.events);
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo aceptar el plan', message: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async () => {
    setBusy('dismiss');
    try {
      await dismissProposal(message.id);
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo descartar', message: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn('mt-3 space-y-3', !pending && status !== 'accepted' && 'opacity-75')}>
      <div className="rounded-xl border border-arcane-400/20 bg-void-950/50 p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-base font-semibold leading-snug text-ink-50">{plan.goal.title}</h3>
          <span className={cn('badge shrink-0', STATUS[status].className)}>{STATUS[status].label}</span>
        </div>
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Skills del objetivo">
          {plan.goal.skillIds.map((id) => (
            <li key={id} className="inline-flex items-center gap-1.5 rounded-full border border-arcane-400/20 bg-void-900/60 py-0.5 pl-0.5 pr-2.5 text-xs font-semibold text-ink-200">
              <SkillBadge skillId={id} size="xs" />
              {SKILLS[id].name}
            </li>
          ))}
        </ul>
        {plan.goal.subSkills.length || plan.goal.targetDays ? (
          <p className="mt-2 text-xs text-ink-400">
            {plan.goal.subSkills.length ? `Subhabilidades: ${plan.goal.subSkills.map((s) => s.name).join(', ')}` : null}
            {plan.goal.subSkills.length && plan.goal.targetDays ? ' · ' : null}
            {plan.goal.targetDays ? `Plazo de referencia: ${horizon(plan.goal.targetDays)}` : null}
          </p>
        ) : null}
        {plan.phases.length ? (
          <ol className="mt-3 space-y-1.5 border-t border-arcane-400/10 pt-2.5">
            {plan.phases.map((phase, i) => (
              <li key={i} className="flex gap-2 text-sm">
                <span className="font-hud text-xs font-semibold leading-5 text-mystic-300">F{i}</span>
                <span className="text-ink-200">
                  <span className="font-semibold text-ink-100">{phase.title}.</span> {phase.description}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      <fieldset>
        <legend className="hud-label mb-2">Misiones del plan {pending ? '· elige cuáles aceptar' : null}</legend>
        <ul className="space-y-2">
          {plan.quests.map((q, i) => {
            const on = include.has(i);
            const expanded = open === i;
            const activates = (q.phase ?? 0) <= 1;
            return (
              <li key={`${q.key ?? ''}${i}`} className={cn('rounded-xl border bg-void-900/45 transition-colors', on || !pending ? 'border-arcane-400/25' : 'border-arcane-400/10')}>
                <div className="flex items-start gap-2.5 p-2.5">
                  {pending ? (
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(i)}
                      aria-label={`Incluir «${q.title}»`}
                      className="mt-1 size-5 shrink-0 cursor-pointer accent-[var(--color-aether-400)]"
                    />
                  ) : (
                    <span className="mt-1 font-hud text-xs font-semibold text-ink-400">{i + 1}.</span>
                  )}
                  <div className={cn('min-w-0 flex-1', pending && !on && 'opacity-55')}>
                    <p className="font-hud text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-mystic-300">
                      {pending ? `${i + 1}. ` : null}
                      {CATEGORY_INFO[q.category].name} · {q.difficulty} · {SKILLS[q.skillId].name}
                    </p>
                    <p className="mt-0.5 text-[0.9375rem] font-semibold leading-snug text-ink-50">{q.title}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-400">
                      <span className="inline-flex items-center gap-1 text-aether-300">
                        <Sparkles size={12} aria-hidden /> {computeQuestXp(q)} XP
                      </span>
                      {q.phase !== undefined ? <span>Fase {q.phase}</span> : null}
                      <span className={activates ? 'text-success-300' : undefined}>{activates ? 'Activa al aceptar' : 'Quedará disponible'}</span>
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={ChevronDown}
                    aria-expanded={expanded}
                    aria-label={expanded ? `Ocultar detalles de «${q.title}»` : `Ver detalles de «${q.title}»`}
                    className={cn('shrink-0 [&_svg]:transition-transform', expanded && '[&_svg]:rotate-180')}
                    onClick={() => setOpen(expanded ? null : i)}
                  />
                </div>
                {expanded ? (
                  <div className="px-2.5 pb-2.5">
                    <QuestDraftCard draft={q} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </fieldset>

      {plan.assumptions.length ? (
        <div className="rounded-xl border border-arcane-400/15 bg-void-950/40 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-arcane-300">
            <Info size={14} aria-hidden /> Supuestos
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-200">
            {plan.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {plan.notes.length ? (
        <div className="rounded-xl border border-warn-400/25 bg-warn-400/5 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-warn-300">
            <CircleAlert size={14} aria-hidden /> Importante
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-200">
            {plan.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-xs text-ink-400">
        {payload.origin === 'system_ai'
          ? 'Propuesto por el proveedor de IA y validado por la app (esquema y reglas de evidencia). La XP la calcula la app.'
          : 'Generado en modo local con plantillas y reglas deterministas, sin IA. La XP la calcula la app.'}
      </p>

      {pending ? (
        <div className="space-y-2">
          <p className="text-sm text-ink-300">
            {chosen.length
              ? `${chosen.length} ${chosen.length === 1 ? 'misión' : 'misiones'} · hasta ${xp} XP · ${activeNow} ${activeNow === 1 ? 'activa' : 'activas'} al aceptar.`
              : 'Elige al menos una misión.'}{' '}
            Para ajustarlo, escríbelo abajo: «más fácil», «quita la misión 3», «solo tengo 15 minutos».
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={Check} loading={busy === 'accept'} disabled={!chosen.length || busy !== null} onClick={accept}>
              Aceptar plan
            </Button>
            <Button variant="ghost" icon={X} loading={busy === 'dismiss'} disabled={busy !== null} onClick={dismiss}>
              Descartar
            </Button>
          </div>
        </div>
      ) : status === 'accepted' && payload.goalId ? (
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={`/quests/goals/${payload.goalId}`} size="sm" variant="secondary" icon={ExternalLink}>
            Ver objetivo
          </ButtonLink>
          <ButtonLink to="/quests" size="sm" variant="ghost">
            Ir al tablero
          </ButtonLink>
        </div>
      ) : status === 'superseded' ? (
        <p className="text-xs text-ink-400">Reemplazado por un plan ajustado más abajo.</p>
      ) : null}
    </div>
  );
}
