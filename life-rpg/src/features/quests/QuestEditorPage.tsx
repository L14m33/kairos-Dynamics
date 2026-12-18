import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Controller, useFieldArray, useForm, useWatch, type Control, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, FileQuestion, ListChecks, Paperclip, Plus, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import { db } from '@/db/db';
import { computeQuestXp, PROGRESSION } from '@/domain/progression';
import { CATEGORY_INFO, DIFFICULTY_LABELS, EVALUATION_METHOD_LABELS, REQUIREMENT_KIND_LABELS } from '@/domain/questLabels';
import { QuestDraftSchema, type QuestDraft } from '@/domain/questDraft';
import { defaultRecurrence, isEditable, questDesignProblems } from '@/domain/questRules';
import {
  EVALUATION_METHODS,
  EvaluationMethodSchema,
  QUEST_CATEGORIES,
  QuestCategorySchema,
  RANKS,
  RankSchema,
  RecurrenceSchema,
  REQUIREMENT_KINDS,
  RequirementKindSchema,
  SkillIdSchema,
  type Origin,
  type Quest,
  type SkillId,
} from '@/domain/schemas';
import { isSkillId, SKILL_LIST } from '@/domain/skills';
import { createQuest, updateQuest, type QuestInput, type QuestionInput } from '@/services/questService';
import { useCelebrate } from '@/hooks/useCelebrate';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { EmptyState } from '@/components/ui/EmptyState';
import { SelectField, Switch, TextAreaField, TextField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';
import { addDays, toLocalDateKey } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { normalizeText } from '@/lib/text';

/* ------------------------------------------------------------------ */
/* Esquema del formulario                                              */
/* ------------------------------------------------------------------ */

const minutesRule = (v: string) => /^\d{1,5}$/.test(v) && Number(v) >= 5 && Number(v) <= 10080;

const FormCriterion = z.object({
  ref: z.string().optional(),
  text: z.string().trim().min(3, 'Describe el criterio (mínimo 3 caracteres)').max(200, 'Máximo 200 caracteres'),
  weight: z.number().int().min(1).max(5),
  required: z.boolean(),
});

const FormRequirement = z.object({
  ref: z.string().optional(),
  kind: RequirementKindSchema,
  description: z.string().trim().min(3, 'Describe la evidencia (mínimo 3 caracteres)').max(200, 'Máximo 200 caracteres'),
  minChars: z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d{1,4}$/.test(v) && Number(v) <= 5000), 'Entre 0 y 5000 caracteres'),
});

const FormQuestion = z
  .object({
    ref: z.string().optional(),
    type: z.enum(['multiple_choice', 'true_false', 'open']),
    prompt: z.string().trim().min(3, 'Escribe la pregunta (mínimo 3 caracteres)').max(500, 'Máximo 500 caracteres'),
    points: z.number().int().min(1).max(10),
    options: z.array(z.object({ value: z.string().trim().max(200, 'Máximo 200 caracteres') })),
    correctIndex: z.string(),
    correct: z.enum(['true', 'false']),
    keyPoints: z.array(z.object({ value: z.string().trim().max(200, 'Máximo 200 caracteres') })),
  })
  .superRefine((q, ctx) => {
    if (q.type === 'multiple_choice') {
      if (q.options.length < 2) ctx.addIssue({ code: 'custom', message: 'Añade al menos 2 opciones', path: ['options'] });
      q.options.forEach((o, i) => {
        if (!o.value) ctx.addIssue({ code: 'custom', message: 'Escribe la opción o quítala', path: ['options', i, 'value'] });
      });
      if (!q.options[Number(q.correctIndex)]) ctx.addIssue({ code: 'custom', message: 'Marca la opción correcta', path: ['correctIndex'] });
    }
    if (q.type === 'open') {
      if (q.keyPoints.length < 1) ctx.addIssue({ code: 'custom', message: 'Añade al menos un punto clave', path: ['keyPoints'] });
      q.keyPoints.forEach((k, i) => {
        if (k.value.length < 2) ctx.addIssue({ code: 'custom', message: 'Escribe el punto clave o quítalo', path: ['keyPoints', i, 'value'] });
      });
    }
  });

const FormSchema = z.object({
  title: z.string().trim().min(3, 'Ponle un nombre (mínimo 3 caracteres)').max(100, 'Máximo 100 caracteres'),
  objective: z.string().trim().min(3, 'Escribe el objetivo (mínimo 3 caracteres)').max(300, 'Máximo 300 caracteres'),
  description: z.string().max(1500, 'Máximo 1500 caracteres'),
  skillId: SkillIdSchema,
  subSkillId: z.string(),
  goalId: z.string(),
  category: QuestCategorySchema,
  difficulty: RankSchema,
  estimatedMinutes: z.string().trim().refine(minutesRule, 'Entre 5 y 10080 minutos'),
  deadline: z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
  recurrence: RecurrenceSchema,
  evaluationMethod: EvaluationMethodSchema,
  passThreshold: z.number().int().min(50).max(100),
  criteria: z.array(FormCriterion).min(1, 'Añade al menos un criterio').max(10),
  evidenceRequirements: z.array(FormRequirement).max(6),
  questions: z.array(FormQuestion).max(30),
  assessmentNote: z.string().max(300, 'Máximo 300 caracteres'),
  accept: z.boolean(),
});
type FormValues = z.infer<typeof FormSchema>;
type FormQuestionValue = FormValues['questions'][number];

const emptyCriterion = (): FormValues['criteria'][number] => ({ text: '', weight: 3, required: false });
const emptyRequirement = (): FormValues['evidenceRequirements'][number] => ({ kind: 'text', description: '', minChars: '' });
const emptyQuestion = (): FormQuestionValue => ({
  type: 'multiple_choice',
  prompt: '',
  points: 1,
  options: [{ value: '' }, { value: '' }],
  correctIndex: '0',
  correct: 'true',
  keyPoints: [{ value: '' }],
});

function defaultsFor(skillId: SkillId, goalId: string): FormValues {
  return {
    title: '',
    objective: '',
    description: '',
    skillId,
    subSkillId: '',
    goalId,
    category: 'side',
    difficulty: 'D',
    estimatedMinutes: '30',
    deadline: '',
    recurrence: 'none',
    evaluationMethod: 'deliverable',
    passThreshold: PROGRESSION.defaultPassThreshold,
    criteria: [{ text: '', weight: 3, required: true }],
    evidenceRequirements: [{ kind: 'text', description: '', minChars: '100' }],
    questions: [],
    assessmentNote: '',
    accept: true,
  };
}

function fromDraft(d: QuestDraft, subSkillId: string): FormValues {
  return {
    ...defaultsFor(d.skillId, ''),
    title: d.title,
    objective: d.objective,
    description: d.description,
    subSkillId,
    category: d.category,
    difficulty: d.difficulty,
    estimatedMinutes: String(d.estimatedMinutes),
    deadline: d.deadlineDays ? addDays(toLocalDateKey(), d.deadlineDays) : '',
    recurrence: d.recurrence ?? defaultRecurrence(d.category),
    evaluationMethod: d.evaluationMethod,
    passThreshold: d.passThreshold ?? PROGRESSION.defaultPassThreshold,
    criteria: d.criteria.map((c) => ({ text: c.text, weight: c.weight, required: c.required })),
    evidenceRequirements: d.evidenceRequirements.map((r) => ({ kind: r.kind, description: r.description, minChars: r.minChars ? String(r.minChars) : '' })),
    questions: (d.assessment?.questions ?? []).map((x) => ({
      ...emptyQuestion(),
      type: x.type,
      prompt: x.prompt,
      points: x.points,
      ...(x.type === 'multiple_choice' ? { options: x.options.map((value) => ({ value })), correctIndex: String(x.correctIndex) } : {}),
      ...(x.type === 'true_false' ? { correct: x.correct ? ('true' as const) : ('false' as const) } : {}),
      ...(x.type === 'open' ? { keyPoints: x.keyPoints.map((value) => ({ value })) } : {}),
    })),
    assessmentNote: d.assessment?.note ?? '',
    accept: false,
  };
}

function fromQuest(q: Quest): FormValues {
  return {
    title: q.title,
    objective: q.objective,
    description: q.description,
    skillId: q.skillId,
    subSkillId: q.subSkillId ?? '',
    goalId: q.goalId ?? '',
    category: q.category,
    difficulty: q.difficulty,
    estimatedMinutes: String(q.estimatedMinutes),
    deadline: q.deadline ?? '',
    recurrence: q.recurrence,
    evaluationMethod: q.evaluationMethod,
    passThreshold: q.passThreshold,
    criteria: q.criteria.map((c) => ({ ref: c.id, text: c.text, weight: c.weight, required: c.required })),
    evidenceRequirements: q.evidenceRequirements.map((r) => ({ ref: r.id, kind: r.kind, description: r.description, minChars: r.minChars ? String(r.minChars) : '' })),
    questions: (q.assessment?.questions ?? []).map((x) => ({
      ...emptyQuestion(),
      ref: x.id,
      type: x.type,
      prompt: x.prompt,
      points: x.points,
      ...(x.type === 'multiple_choice' ? { options: x.options.map((value) => ({ value })), correctIndex: String(x.correctIndex) } : {}),
      ...(x.type === 'true_false' ? { correct: x.correct ? ('true' as const) : ('false' as const) } : {}),
      ...(x.type === 'open' ? { keyPoints: x.keyPoints.map((value) => ({ value })) } : {}),
    })),
    assessmentNote: q.assessment?.note ?? '',
    accept: false,
  };
}

function toQuestion(q: FormQuestionValue): QuestionInput {
  const base = { id: q.ref, prompt: q.prompt.trim(), points: q.points };
  if (q.type === 'multiple_choice') return { ...base, type: 'multiple_choice', options: q.options.map((o) => o.value.trim()), correctIndex: Number(q.correctIndex) };
  if (q.type === 'true_false') return { ...base, type: 'true_false', correct: q.correct === 'true' };
  return { ...base, type: 'open', keyPoints: q.keyPoints.map((k) => k.value.trim()) };
}

function toInput(v: FormValues): QuestInput {
  return {
    title: v.title,
    objective: v.objective,
    description: v.description,
    skillId: v.skillId,
    subSkillId: v.subSkillId || undefined,
    goalId: v.goalId || undefined,
    category: v.category,
    difficulty: v.difficulty,
    estimatedMinutes: Number(v.estimatedMinutes),
    deadline: v.deadline || undefined,
    recurrence: v.recurrence,
    evaluationMethod: v.evaluationMethod,
    passThreshold: v.passThreshold,
    criteria: v.criteria.map((c) => ({ id: c.ref, text: c.text, weight: c.weight, required: c.required })),
    evidenceRequirements: v.evidenceRequirements.map((r) => ({ id: r.ref, kind: r.kind, description: r.description, minChars: r.minChars ? Number(r.minChars) : undefined })),
    assessment: v.questions.length ? { questions: v.questions.map(toQuestion), note: v.assessmentNote.trim() || undefined } : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function QuestEditorPage() {
  const { questId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const existing = useLiveQuery(async () => (questId ? ((await db.quests.get(questId)) ?? null) : undefined), [questId]);
  // La primera versión cargada es la que se edita (no se reinicia si cambia mientras escribes).
  const [initialQuest, setInitialQuest] = useState<Quest | null | undefined>(undefined);
  if (questId && existing !== undefined && initialQuest === undefined) setInitialQuest(existing);

  // Propuesta de THE SYSTEM para personalizar: se valida con su esquema antes de usarla.
  const [draft] = useState(() => {
    const parsed = QuestDraftSchema.safeParse((location.state as { draft?: unknown } | null)?.draft);
    return parsed.success ? parsed.data : null;
  });
  const draftSubSkill = useLiveQuery(async () => {
    if (!draft?.subSkillName) return '';
    const subs = await db.subSkills.where('skillId').equals(draft.skillId).toArray();
    return subs.find((s) => normalizeText(s.name) === normalizeText(draft.subSkillName!))?.id ?? '';
  }, [draft]);

  if (!questId) {
    if (draft) {
      if (draftSubSkill === undefined) return <InlineLoading label="Preparando la propuesta" />;
      return <QuestForm initial={fromDraft(draft, draftSubSkill)} origin="system_local" />;
    }
    const skillParam = params.get('skill');
    return <QuestForm initial={defaultsFor(skillParam && isSkillId(skillParam) ? skillParam : 'intelligence', params.get('goal') ?? '')} />;
  }
  if (initialQuest === undefined) return <InlineLoading label="Cargando misión" />;
  if (initialQuest === null) {
    return (
      <div className="page">
        <PageHeader title="Misión no encontrada" back="/quests" />
        <EmptyState icon={FileQuestion} title="Esta misión ya no existe" action={<ButtonLink to="/quests">Volver al tablero</ButtonLink>} />
      </div>
    );
  }
  if (!isEditable(initialQuest)) {
    return (
      <div className="page">
        <PageHeader title="Editar misión" back={`/quests/${initialQuest.id}`} />
        <EmptyState icon={CircleAlert} title="Esta misión ya no se puede editar" action={<ButtonLink to={`/quests/${initialQuest.id}`}>Ver misión</ButtonLink>}>
          Solo se editan misiones disponibles, aceptadas o en curso. Una misión entregada se evalúa tal como se entregó.
        </EmptyState>
      </div>
    );
  }
  return <QuestForm key={initialQuest.id} initial={fromQuest(initialQuest)} quest={initialQuest} />;
}

function QuestForm({ initial, quest, origin = 'manual' }: { initial: FormValues; quest?: Quest; origin?: Origin }) {
  const navigate = useNavigate();
  const toast = useToast();
  const celebrate = useCelebrate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const editing = !!quest;
  const today = toLocalDateKey();

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: initial, mode: 'onSubmit' });
  const { register, control, setValue, formState } = form;
  const errors = formState.errors;
  const criteria = useFieldArray({ control, name: 'criteria' });
  const requirements = useFieldArray({ control, name: 'evidenceRequirements' });
  const questions = useFieldArray({ control, name: 'questions' });

  // Un aviso general deja de valer en cuanto el jugador vuelve a editar el formulario.
  useEffect(() => {
    const subscription = form.watch(() => setError(null));
    return () => subscription.unsubscribe();
  }, [form]);

  const [skillId, category, difficulty, minutes, watchedReqs, watchedQuestions, watchedCriteria, accept] = useWatch({
    control,
    name: ['skillId', 'category', 'difficulty', 'estimatedMinutes', 'evidenceRequirements', 'questions', 'criteria', 'accept'],
  });
  const xp = computeQuestXp({ difficulty, category, estimatedMinutes: minutesRule(minutes ?? '') ? Number(minutes) : 0 });
  const problems = questDesignProblems({
    evidenceRequirements: watchedReqs ?? [],
    assessment: watchedQuestions?.length ? watchedQuestions : undefined,
    difficulty,
    criteria: watchedCriteria ?? [],
  });

  const lookups = useLiveQuery(async () => {
    const [subSkills, goals] = await Promise.all([db.subSkills.where('skillId').equals(skillId).toArray(), db.goals.toArray()]);
    return {
      subSkills: subSkills.sort((a, b) => (a.origin === b.origin ? a.name.localeCompare(b.name) : a.origin === 'seed' ? -1 : 1)),
      goals: goals.filter((g) => g.status === 'active' || g.id === initial.goalId),
    };
  }, [skillId, initial.goalId]);

  const showError = (message: string) => {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  };

  const submit = form.handleSubmit(
    async (values) => {
      if (problems.length) return showError(problems.join(' '));
      setBusy(true);
      setError(null);
      try {
        if (quest) {
          await updateQuest(quest.id, toInput(values));
          toast.push({ tone: 'success', title: 'Misión actualizada', message: values.title });
          navigate(`/quests/${quest.id}`, { replace: true });
        } else {
          const result = await createQuest(toInput(values), { origin, accept: values.accept });
          toast.push({ tone: 'success', title: 'Misión creada', message: values.accept ? 'Aceptada y lista en tus misiones activas.' : 'Disponible en tu tablero.' });
          celebrate(result.events);
          navigate(`/quests/${result.quest.id}`, { replace: true });
        }
      } catch (e) {
        showError(errorMessage(e));
      } finally {
        setBusy(false);
      }
    },
    () => showError('Revisa los campos marcados en rojo.'),
  );

  return (
    <div className="page">
      <PageHeader
        kicker={editing ? '[ EDIT QUEST ]' : '[ NEW QUEST ]'}
        title={editing ? 'Editar misión' : 'Nueva misión'}
        subtitle={
          editing
            ? 'La XP se recalcula con la fórmula al guardar.'
            : origin === 'manual'
              ? 'Crea una misión manual. No necesitas IA: tú defines cómo se demuestra y se evalúa.'
              : 'Propuesta de THE SYSTEM (modo local). Ajústala a tu medida antes de crearla.'
        }
        back={quest ? `/quests/${quest.id}` : '/quests'}
      />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Panel title="Misión" corners>
          <div className="space-y-4">
            <TextField label="Nombre" required maxLength={100} placeholder="p. ej. Resumen del capítulo 3" error={errors.title?.message} {...register('title')} />
            <TextAreaField
              label="Objetivo"
              required
              rows={2}
              maxLength={300}
              help="Qué tendrás logrado al terminar, de forma comprobable."
              error={errors.objective?.message}
              {...register('objective')}
            />
            <TextAreaField label="Descripción" rows={3} maxLength={1500} help="Contexto, pasos o recursos (opcional)." error={errors.description?.message} {...register('description')} />
          </div>
        </Panel>

        <Panel title="Skill y objetivo">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Skill"
              required
              options={SKILL_LIST.map((s) => ({ value: s.id, label: `${s.name} · ${s.label}` }))}
              {...register('skillId', { onChange: () => setValue('subSkillId', '') })}
            />
            {/* Controlados: sus opciones llegan después del primer render y el valor inicial debe verse al cargar. */}
            <Controller
              control={control}
              name="subSkillId"
              render={({ field }) => (
                <SelectField
                  label="Subhabilidad"
                  placeholder="Sin subhabilidad"
                  options={(lookups?.subSkills ?? []).map((s) => ({ value: s.id, label: s.name }))}
                  {...field}
                />
              )}
            />
            <Controller
              control={control}
              name="goalId"
              render={({ field }) => (
                <SelectField
                  label="Objetivo vinculado"
                  placeholder="Sin objetivo"
                  className="sm:col-span-2"
                  options={(lookups?.goals ?? []).map((g) => ({ value: g.id, label: g.title }))}
                  help={lookups && lookups.goals.length === 0 ? 'Aún no tienes objetivos activos. Puedes crearlos en QUESTS → Objetivos.' : undefined}
                  {...field}
                />
              )}
            />
          </div>
        </Panel>

        <Panel title="Clasificación">
          <div className="space-y-4">
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <div>
                  <p className="field-label">Categoría</p>
                  <ChoiceGroup
                    label="Categoría"
                    value={field.value}
                    onChange={(c) => {
                      field.onChange(c);
                      setValue('recurrence', defaultRecurrence(c));
                    }}
                    className="flex flex-wrap gap-2"
                    itemClassName="chip"
                    choices={QUEST_CATEGORIES.map((c) => ({ value: c, label: `${CATEGORY_INFO[c].name}: ${CATEGORY_INFO[c].label}`, render: () => CATEGORY_INFO[c].name }))}
                  />
                  <p className="field-help mt-2">{CATEGORY_INFO[field.value].description}</p>
                </div>
              )}
            />
            <Controller
              control={control}
              name="difficulty"
              render={({ field }) => (
                <div>
                  <p className="field-label">Dificultad</p>
                  <ChoiceGroup
                    label="Dificultad"
                    value={field.value}
                    onChange={field.onChange}
                    className="flex flex-wrap gap-2"
                    itemClassName="chip min-w-11 justify-center px-2 font-hud"
                    choices={RANKS.map((r) => ({ value: r, label: `Dificultad ${r}: ${DIFFICULTY_LABELS[r]}`, render: () => r }))}
                  />
                  <p className="field-help mt-2">
                    {DIFFICULTY_LABELS[field.value]} · necesita al menos {PROGRESSION.minEvidenceByDifficulty[field.value]}{' '}
                    {PROGRESSION.minEvidenceByDifficulty[field.value] === 1 ? 'evidencia' : 'evidencias'} (las preguntas cuentan como una).
                  </p>
                </div>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Tiempo estimado (minutos)" required type="number" inputMode="numeric" min={5} max={10080} error={errors.estimatedMinutes?.message} {...register('estimatedMinutes')} />
              <TextField label="Fecha límite" type="date" min={editing ? undefined : today} help="Opcional. Nunca se pierde XP por no cumplirla." error={errors.deadline?.message} {...register('deadline')} />
            </div>
            <Controller
              control={control}
              name="recurrence"
              render={({ field }) => (
                <div>
                  <p className="field-label">Repetición</p>
                  <ChoiceGroup
                    label="Repetición"
                    value={field.value}
                    onChange={field.onChange}
                    className="flex flex-wrap gap-2"
                    itemClassName="chip"
                    choices={[
                      { value: 'none', label: 'Única', render: () => 'Única' },
                      { value: 'daily', label: 'Diaria', render: () => 'Diaria' },
                      { value: 'weekly', label: 'Semanal', render: () => 'Semanal' },
                    ]}
                  />
                  <p className="field-help mt-2">
                    {field.value === 'none'
                      ? 'Se completa una sola vez.'
                      : field.value === 'daily'
                        ? 'Se renueva cada día: una recompensa por día, con evidencia nueva.'
                        : 'Se renueva cada semana (lunes): una recompensa por semana, con evidencia nueva.'}
                  </p>
                </div>
              )}
            />
          </div>
        </Panel>

        <Panel title="Evaluación" icon={ListChecks}>
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Método" options={EVALUATION_METHODS.map((m) => ({ value: m, label: EVALUATION_METHOD_LABELS[m] }))} {...register('evaluationMethod')} />
              <SelectField
                label="Nota mínima para aprobar"
                options={Array.from({ length: 11 }, (_, i) => 50 + i * 5).map((n) => ({ value: String(n), label: `${n} / 100` }))}
                {...register('passThreshold', { valueAsNumber: true })}
              />
            </div>

            <fieldset>
              <legend className="field-label">Criterios de evaluación</legend>
              <p className="field-help -mt-1 mb-2">Cómo sabrás si lo hiciste bien. Un criterio obligatorio debe cumplirse por completo para aprobar.</p>
              {errors.criteria?.root?.message || errors.criteria?.message ? (
                <p className="field-error mb-2" role="alert">
                  {errors.criteria?.root?.message ?? errors.criteria?.message}
                </p>
              ) : null}
              <ol className="space-y-3">
                {criteria.fields.map((f, i) => (
                  <li key={f.id} className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3">
                    <TextField label={`Criterio ${i + 1}`} required maxLength={200} error={errors.criteria?.[i]?.text?.message} {...register(`criteria.${i}.text`)} />
                    <div className="mt-3 flex flex-wrap items-end gap-3">
                      <SelectField
                        label="Peso"
                        className="w-28"
                        options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
                        {...register(`criteria.${i}.weight`, { valueAsNumber: true })}
                      />
                      <label className="flex min-h-11 items-center gap-2 text-sm text-ink-200">
                        <input type="checkbox" className="size-5 accent-arcane-500" {...register(`criteria.${i}.required`)} /> Obligatorio
                      </label>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Trash2}
                        className="ml-auto"
                        disabled={criteria.fields.length <= 1}
                        onClick={() => criteria.remove(i)}
                        aria-label={`Quitar criterio ${i + 1}`}
                      />
                    </div>
                  </li>
                ))}
              </ol>
              <Button size="sm" icon={Plus} className="mt-3" disabled={criteria.fields.length >= 10} onClick={() => criteria.append(emptyCriterion())}>
                Añadir criterio
              </Button>
            </fieldset>

            <fieldset>
              <legend className="field-label flex items-center gap-1.5">
                <Paperclip size={14} aria-hidden /> Evidencia requerida
              </legend>
              <p className="field-help -mt-1 mb-2">Lo que entregarás para demostrar el trabajo: un texto, un enlace, una imagen o un registro del diario.</p>
              <ol className="space-y-3">
                {requirements.fields.map((f, i) => (
                  <RequirementRow key={f.id} index={i} control={control} register={register} errors={errors} onRemove={() => requirements.remove(i)} />
                ))}
              </ol>
              {requirements.fields.length === 0 ? <p className="text-sm text-ink-400">Sin requisitos de evidencia: la misión necesitará preguntas de evaluación.</p> : null}
              <Button size="sm" icon={Plus} className="mt-3" disabled={requirements.fields.length >= 6} onClick={() => requirements.append(emptyRequirement())}>
                Añadir evidencia
              </Button>
            </fieldset>

            <fieldset>
              <legend className="field-label">Preguntas de evaluación (opcional)</legend>
              <p className="field-help -mt-1 mb-2">
                Opción múltiple y verdadero/falso se corrigen solas; en las abiertas, el jugador marca los puntos clave que cubrió. Con preguntas, la nota es 70 % examen y 30 % rúbrica.
              </p>
              <ol className="space-y-3">
                {questions.fields.map((f, i) => (
                  <QuestionEditor key={f.id} index={i} control={control} register={register} errors={errors} onRemove={() => questions.remove(i)} />
                ))}
              </ol>
              <Button size="sm" icon={Plus} className="mt-3" disabled={questions.fields.length >= 30} onClick={() => questions.append(emptyQuestion())}>
                Añadir pregunta
              </Button>
              {questions.fields.length > 0 ? (
                <TextField label="Nota sobre las preguntas" className="mt-3" maxLength={300} placeholder="p. ej. Fuente: capítulo 3 del libro" error={errors.assessmentNote?.message} {...register('assessmentNote')} />
              ) : null}
            </fieldset>
          </div>
        </Panel>

        <Panel variant="system" corners>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="hud-label">XP potencial</p>
              <p className="mt-1 text-sm text-ink-300">Calculada por la fórmula: dificultad × categoría × tiempo.</p>
            </div>
            <p className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-hud text-2xl font-semibold text-aether-300" aria-live="polite">
              <Sparkles size={20} aria-hidden /> {xp} XP
            </p>
          </div>
          {problems.length ? (
            <ul className="mt-3 space-y-1.5 text-sm text-warn-300">
              {problems.map((p) => (
                <li key={p} className="flex gap-2">
                  <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {p}
                </li>
              ))}
            </ul>
          ) : null}
          {!editing ? (
            <div className="mt-3 border-t border-arcane-400/15 pt-3">
              <Switch
                checked={accept}
                onChange={(v) => setValue('accept', v)}
                label="Aceptar al crear"
                description={accept ? 'Irá directamente a tus misiones activas.' : 'Quedará disponible para aceptarla más tarde.'}
              />
            </div>
          ) : null}
          {error ? (
            <div ref={errorRef} tabIndex={-1} role="alert" className="mt-3 flex gap-2 rounded-xl border border-danger-400/40 bg-danger-400/10 p-3 text-sm text-danger-300 outline-none">
              <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> {error}
            </div>
          ) : null}
          <Button type="submit" variant="primary" block className="mt-4" loading={busy}>
            {editing ? 'Guardar cambios' : 'Crear misión'}
          </Button>
        </Panel>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Filas de requisitos y preguntas                                     */
/* ------------------------------------------------------------------ */

interface RowProps {
  index: number;
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  errors: ReturnType<typeof useForm<FormValues>>['formState']['errors'];
  onRemove: () => void;
}

function RequirementRow({ index, control, register, errors, onRemove }: RowProps) {
  const kind = useWatch({ control, name: `evidenceRequirements.${index}.kind` });
  const rowErrors = errors.evidenceRequirements?.[index];
  return (
    <li className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3">
      <div className="flex items-end gap-3">
        <SelectField
          label={`Evidencia ${index + 1}: tipo`}
          className="flex-1"
          options={REQUIREMENT_KINDS.map((k) => ({ value: k, label: REQUIREMENT_KIND_LABELS[k] }))}
          {...register(`evidenceRequirements.${index}.kind`)}
        />
        <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} aria-label={`Quitar evidencia ${index + 1}`} className="mb-1" />
      </div>
      <TextField
        label="Qué debe mostrar"
        required
        className="mt-3"
        maxLength={200}
        placeholder={kind === 'log' ? 'p. ej. Registro de la sesión de práctica' : kind === 'link' ? 'p. ej. Enlace al repositorio' : 'p. ej. Resumen con tus palabras'}
        error={rowErrors?.description?.message}
        {...register(`evidenceRequirements.${index}.description`)}
      />
      {kind === 'text' || kind === 'any' ? (
        <TextField
          label="Mínimo de caracteres (texto)"
          className="mt-3"
          type="number"
          inputMode="numeric"
          min={0}
          max={5000}
          help="Opcional. Ayuda a que la evidencia tenga contenido real."
          error={rowErrors?.minChars?.message}
          {...register(`evidenceRequirements.${index}.minChars`)}
        />
      ) : null}
    </li>
  );
}

function QuestionEditor({ index, control, register, errors, onRemove }: RowProps) {
  const type = useWatch({ control, name: `questions.${index}.type` });
  const options = useFieldArray({ control, name: `questions.${index}.options` });
  const keyPoints = useFieldArray({ control, name: `questions.${index}.keyPoints` });
  const qErrors = errors.questions?.[index];
  return (
    <li className="rounded-xl border border-mystic-400/20 bg-void-900/50 p-3">
      <div className="flex items-end gap-3">
        <SelectField
          label={`Pregunta ${index + 1}: tipo`}
          className="flex-1"
          options={[
            { value: 'multiple_choice', label: 'Opción múltiple' },
            { value: 'true_false', label: 'Verdadero o falso' },
            { value: 'open', label: 'Abierta' },
          ]}
          {...register(`questions.${index}.type`)}
        />
        <SelectField
          label="Puntos"
          className="w-24"
          options={Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
          {...register(`questions.${index}.points`, { valueAsNumber: true })}
        />
        <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} aria-label={`Quitar pregunta ${index + 1}`} className="mb-1" />
      </div>
      <TextAreaField label="Enunciado" required rows={2} className="mt-3" maxLength={500} error={qErrors?.prompt?.message} {...register(`questions.${index}.prompt`)} />

      {type === 'multiple_choice' ? (
        <fieldset className="mt-3">
          <legend className="field-label">Opciones (marca la correcta)</legend>
          {qErrors?.options?.root?.message || qErrors?.options?.message || qErrors?.correctIndex?.message ? (
            <p className="field-error mb-2" role="alert">
              {qErrors?.options?.root?.message ?? qErrors?.options?.message ?? qErrors?.correctIndex?.message}
            </p>
          ) : null}
          <ul className="space-y-2">
            {options.fields.map((f, oi) => (
              <li key={f.id} className="flex items-start gap-2">
                <input
                  type="radio"
                  value={String(oi)}
                  className="mt-3.5 size-5 shrink-0 accent-success-400"
                  aria-label={`Opción ${oi + 1} es la correcta`}
                  {...register(`questions.${index}.correctIndex`)}
                />
                <TextField
                  label={`Opción ${oi + 1}`}
                  className="flex-1 [&>label]:sr-only"
                  maxLength={200}
                  placeholder={`Opción ${oi + 1}`}
                  error={qErrors?.options?.[oi]?.value?.message}
                  {...register(`questions.${index}.options.${oi}.value`)}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  className="mt-1"
                  disabled={options.fields.length <= 2}
                  onClick={() => options.remove(oi)}
                  aria-label={`Quitar opción ${oi + 1}`}
                />
              </li>
            ))}
          </ul>
          <Button size="sm" icon={Plus} className="mt-2" disabled={options.fields.length >= 6} onClick={() => options.append({ value: '' })}>
            Añadir opción
          </Button>
        </fieldset>
      ) : null}

      {type === 'true_false' ? (
        <fieldset className="mt-3">
          <legend className="field-label">Respuesta correcta</legend>
          <div className="flex gap-4">
            {(['true', 'false'] as const).map((v) => (
              <label key={v} className="flex min-h-11 items-center gap-2 text-sm text-ink-100">
                <input type="radio" value={v} className="size-5 accent-success-400" {...register(`questions.${index}.correct`)} /> {v === 'true' ? 'Verdadero' : 'Falso'}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {type === 'open' ? (
        <fieldset className="mt-3">
          <legend className="field-label">Puntos clave de una buena respuesta</legend>
          {qErrors?.keyPoints?.root?.message || qErrors?.keyPoints?.message ? (
            <p className="field-error mb-2" role="alert">
              {qErrors?.keyPoints?.root?.message ?? qErrors?.keyPoints?.message}
            </p>
          ) : null}
          <ul className="space-y-2">
            {keyPoints.fields.map((f, ki) => (
              <li key={f.id} className="flex items-start gap-2">
                <TextField
                  label={`Punto clave ${ki + 1}`}
                  className="flex-1 [&>label]:sr-only"
                  maxLength={200}
                  placeholder={`Punto clave ${ki + 1}`}
                  error={qErrors?.keyPoints?.[ki]?.value?.message}
                  {...register(`questions.${index}.keyPoints.${ki}.value`)}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  className="mt-1"
                  disabled={keyPoints.fields.length <= 1}
                  onClick={() => keyPoints.remove(ki)}
                  aria-label={`Quitar punto clave ${ki + 1}`}
                />
              </li>
            ))}
          </ul>
          <Button size="sm" icon={Plus} className="mt-2" disabled={keyPoints.fields.length >= 6} onClick={() => keyPoints.append({ value: '' })}>
            Añadir punto clave
          </Button>
        </fieldset>
      ) : null}
    </li>
  );
}
