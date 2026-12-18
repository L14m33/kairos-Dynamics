import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CircleAlert, FileQuestion } from 'lucide-react';
import { db } from '@/db/db';
import type { Goal, SkillId } from '@/domain/schemas';
import { SKILL_LIST } from '@/domain/skills';
import { createGoal, updateGoal } from '@/services/goalService';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { toLocalDateKey } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';

export default function GoalEditorPage() {
  const { goalId } = useParams();
  const existing = useLiveQuery(async () => (goalId ? ((await db.goals.get(goalId)) ?? null) : undefined), [goalId]);
  const [initial, setInitial] = useState<Goal | null | undefined>(undefined);
  if (goalId && existing !== undefined && initial === undefined) setInitial(existing);

  if (!goalId) return <GoalForm />;
  if (initial === undefined) return <InlineLoading label="Cargando objetivo" />;
  if (initial === null) {
    return (
      <div className="page">
        <PageHeader title="Objetivo no encontrado" back="/quests?view=goals" />
        <EmptyState icon={FileQuestion} title="Este objetivo ya no existe" action={<ButtonLink to="/quests?view=goals">Ver objetivos</ButtonLink>} />
      </div>
    );
  }
  return <GoalForm key={initial.id} goal={initial} />;
}

function GoalForm({ goal }: { goal?: Goal }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [skills, setSkills] = useState<SkillId[]>(goal?.skillIds ?? []);
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '');
  const [errors, setErrors] = useState<{ title?: string; skills?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const toggle = (id: SkillId) => setSkills((list) => (list.includes(id) ? list.filter((s) => s !== id) : [...list, id]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (title.trim().length < 3) next.title = 'Escribe el objetivo (mínimo 3 caracteres)';
    if (skills.length === 0) next.skills = 'Elige al menos una skill';
    setErrors(next);
    if (next.title || next.skills) return;
    setBusy(true);
    try {
      const input = { title, description, skillIds: skills, subSkillIds: goal?.subSkillIds ?? [], targetDate: targetDate || undefined };
      if (goal) {
        await updateGoal(goal.id, input);
        toast.push({ tone: 'success', title: 'Objetivo actualizado' });
        navigate(`/quests/goals/${goal.id}`, { replace: true });
      } else {
        const created = await createGoal(input);
        toast.push({ tone: 'system', title: '[ NEW OBJECTIVE DETECTED ]', message: 'Ahora crea sus misiones: pasos medibles para lograrlo.' });
        navigate(`/quests/goals/${created.id}`, { replace: true });
      }
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        kicker={goal ? '[ EDIT OBJECTIVE ]' : '[ NEW OBJECTIVE ]'}
        title={goal ? 'Editar objetivo' : 'Nuevo objetivo'}
        subtitle="Lo que quieres lograr. Las misiones serán los pasos para conseguirlo."
        back={goal ? `/quests/goals/${goal.id}` : '/quests?view=goals'}
      />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Panel corners>
          <div className="space-y-4">
            <TextField
              label="Objetivo"
              required
              maxLength={120}
              placeholder="p. ej. Alcanzar un nivel B2 de inglés"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={errors.title}
            />
            <TextAreaField
              label="Descripción"
              rows={3}
              maxLength={1000}
              help="Por qué te importa y cómo sabrás que lo lograste."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <TextField
              label="Fecha objetivo"
              type="date"
              min={goal ? undefined : toLocalDateKey()}
              help="Opcional. Una referencia, no una penalización."
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
        </Panel>
        <Panel title="Skills que entrena">
          <div role="group" aria-label="Skills del objetivo" className="grid grid-cols-2 gap-2">
            {SKILL_LIST.map((s) => {
              const on = skills.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(s.id)}
                  className={cn(
                    'relative flex min-h-14 items-center gap-2 rounded-xl border p-2.5 text-left transition-colors',
                    on ? 'border-arcane-400/70 bg-arcane-500/15' : 'border-arcane-400/15 bg-void-900/50 hover:border-arcane-400/35',
                  )}
                >
                  <SkillBadge skillId={s.id} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-hud text-xs font-semibold tracking-[0.04em] text-ink-50">{s.name}</span>
                    <span className="block truncate text-xs text-ink-400">{s.label}</span>
                  </span>
                  {on ? (
                    <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-aether-400 text-void-950 shadow-[0_0_8px_rgb(63_216_255/0.6)]" aria-hidden>
                      <Check size={13} strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {errors.skills ? (
            <p className="field-error mt-2" role="alert">
              {errors.skills}
            </p>
          ) : null}
        </Panel>
        {errors.form ? (
          <p role="alert" className="flex gap-2 rounded-xl border border-danger-400/40 bg-danger-400/10 p-3 text-sm text-danger-300">
            <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> {errors.form}
          </p>
        ) : null}
        <Button type="submit" variant="primary" block loading={busy}>
          {goal ? 'Guardar cambios' : 'Crear objetivo'}
        </Button>
      </form>
    </div>
  );
}
