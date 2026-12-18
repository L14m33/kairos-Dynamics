import { useEffect, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleCheck, Info, Plus, Sparkles, X } from 'lucide-react';
import { db } from '@/db/db';
import { promptOfTheDay } from '@/domain/insights';
import { assessLogReward, learningText } from '@/domain/logRules';
import { PROGRESSION } from '@/domain/progression';
import { LocalDateSchema, type CustomFieldDef, type DailyLog, type Evidence, type SkillId, type SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import {
  loadLogRewardContext,
  MAX_CUSTOM_FIELDS_PER_LOG,
  MAX_EVIDENCE_PER_LOG,
  saveLog,
  type SaveLogResult,
} from '@/services/logService';
import { useCelebrate } from '@/hooks/useCelebrate';
import { useOpenSession } from '@/hooks/useOpenSession';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { SelectField, Switch, TextAreaField, TextField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { toLocalDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { EvidenceEditor, toEvidenceItem, type EvidenceItem } from './EvidenceEditor';

const MAX_TEXT = 'Máximo 4000 caracteres';

const FormSchema = z
  .object({
    activity: z.string().trim().min(2, 'Describe la actividad (mínimo 2 caracteres)').max(120, 'Máximo 120 caracteres'),
    date: LocalDateSchema,
    duration: z
      .string()
      .trim()
      .refine((v) => v === '' || (/^\d{1,4}$/.test(v) && Number(v) <= 1440), 'Escribe los minutos (0 a 1440)'),
    subSkillId: z.string(),
    description: z.string().max(4000, MAX_TEXT),
    learning: z.string().max(4000, MAX_TEXT),
    reflection: z.string().max(4000, MAX_TEXT),
    fields: z.record(z.string(), z.string().max(4000, MAX_TEXT)),
    customFields: z
      .array(
        z
          .object({ label: z.string().trim().max(40, 'Máximo 40 caracteres'), value: z.string().max(2000, 'Máximo 2000 caracteres') })
          .refine((f) => !f.value.trim() || f.label.trim().length > 0, { message: 'Ponle un nombre al campo', path: ['label'] }),
      )
      .max(MAX_CUSTOM_FIELDS_PER_LOG),
  })
  .refine((v) => v.date <= toLocalDateKey(), { message: 'La fecha no puede estar en el futuro', path: ['date'] });
type FormValues = z.infer<typeof FormSchema>;

export interface LogFormSheetProps {
  open: boolean;
  onClose: () => void;
  skillId: SkillId;
  /** Registro a editar; si no se indica, se crea uno nuevo. */
  log?: DailyLog;
  /** Misión a la que pertenece el registro (al registrarlo desde una misión). */
  questId?: string;
  /** Pregunta de reflexión sugerida (p. ej. desde SYSTEM INSIGHTS). */
  prompt?: string;
  onSaved?: (result: SaveLogResult) => void;
}

/** Formulario del diario de una skill: crear o editar un registro. */
export function LogFormSheet(props: LogFormSheetProps) {
  const session = useOpenSession(props.open);
  return <LogFormSheetBody key={session} {...props} />;
}

function LogFormSheetBody({ open, onClose, skillId: skillProp, log, questId, prompt, onSaved }: LogFormSheetProps) {
  const skillId = log?.skillId ?? skillProp;
  const skill = SKILLS[skillId];
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);
  const [xpPreview, setXpPreview] = useState(0);

  // Datos iniciales: se leen una vez por apertura (el formulario no se reinicia si cambian después).
  const [initial, setInitial] = useState<{ template: CustomFieldDef[]; subSkills: SubSkill[]; evidence: Evidence[] } | null>(null);
  const loaded = useLiveQuery(async () => {
    const [state, subSkills, evidence] = await Promise.all([
      db.skills.get(skillId),
      db.subSkills.where('skillId').equals(skillId).toArray(),
      log ? db.evidence.where('logId').equals(log.id).toArray() : Promise.resolve([] as Evidence[]),
    ]);
    subSkills.sort((a, b) => (a.origin === b.origin ? a.createdAt.localeCompare(b.createdAt) : a.origin === 'seed' ? -1 : 1));
    return { template: state?.customFields ?? [], subSkills, evidence };
  }, [skillId, log?.id]);
  if (loaded && !initial) setInitial(loaded);

  const done = (result: SaveLogResult) => {
    if (result.events.length) {
      celebrate(result.events);
    } else {
      const rewarded = result.decision.code === 'already_rewarded_log';
      toast.push({
        tone: 'success',
        title: log ? 'Registro actualizado' : rewarded ? 'Registro guardado' : 'Registro guardado sin XP',
        message: rewarded ? undefined : result.decision.message,
        durationMs: 5200,
      });
    }
    onSaved?.(result);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      title={log ? 'Editar registro' : 'Registrar actividad'}
      description={`Diario de ${skill.name} · ${skill.label}`}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" block onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" block type="submit" form="log-form" loading={busy} disabled={!initial}>
            {xpPreview > 0 ? `Guardar · +${xpPreview} XP` : 'Guardar'}
          </Button>
        </div>
      }
    >
      {initial ? (
        <LogForm
          skillId={skillId}
          log={log}
          questId={questId}
          prompt={prompt}
          template={initial.template}
          subSkills={loaded?.subSkills ?? initial.subSkills}
          evidence={initial.evidence}
          setBusy={setBusy}
          onPreview={setXpPreview}
          onDone={done}
          onError={(e) => toast.push({ tone: 'error', title: 'No se pudo guardar', message: errorMessage(e) })}
        />
      ) : (
        <InlineLoading label="Preparando el diario…" />
      )}
    </Sheet>
  );
}

interface LogFormProps {
  skillId: SkillId;
  log?: DailyLog;
  questId?: string;
  prompt?: string;
  template: CustomFieldDef[];
  subSkills: SubSkill[];
  evidence: Evidence[];
  setBusy: (busy: boolean) => void;
  onPreview: (xp: number) => void;
  onDone: (result: SaveLogResult) => void;
  onError: (e: unknown) => void;
}

function LogForm({ skillId, log, questId, prompt, template, subSkills, evidence, setBusy, onPreview, onDone, onError }: LogFormProps) {
  const skill = SKILLS[skillId];
  const journal = skill.journal;
  const today = toLocalDateKey();

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      activity: log?.activity ?? '',
      date: log?.date ?? today,
      duration: log?.durationMin !== undefined ? String(log.durationMin) : '',
      subSkillId: log?.subSkillId ?? '',
      description: log?.description ?? '',
      learning: log?.learning ?? '',
      reflection: log?.reflection ?? '',
      fields: Object.fromEntries(journal.fields.map((f) => [f.key, log?.fields[f.key] ?? ''])),
      customFields: log ? log.customFields.map((f) => ({ ...f })) : template.map((t) => ({ label: t.label, value: '' })),
    },
  });
  const custom = useFieldArray({ control: form.control, name: 'customFields' });
  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>(() =>
    evidence
      .filter((e): e is Evidence & { kind: 'text' | 'link' | 'image' } => e.kind !== 'log')
      .map((e) => toEvidenceItem({ id: e.id, kind: e.kind, text: e.text, url: e.url, imageDataUrl: e.imageDataUrl, caption: e.caption })),
  );
  const [saveTemplate, setSaveTemplate] = useState(false);
  const errors = form.formState.errors;

  // Vista previa honesta de la XP: usa exactamente las mismas reglas que el guardado.
  const [date, learning, reflection] = useWatch({ control: form.control, name: ['date', 'learning', 'reflection'] });
  const validDate = LocalDateSchema.safeParse(date).success;
  const ctx = useLiveQuery(() => (validDate ? loadLogRewardContext(skillId, date, log?.id) : undefined), [skillId, date, validDate, log?.id]);
  const decision = ctx && validDate ? assessLogReward({ date, learning, reflection }, ctx) : undefined;
  const previewXp = decision?.eligible ? decision.amount : 0;
  useEffect(() => onPreview(previewXp), [previewXp, onPreview]);
  const learnedChars = learningText({ learning, reflection }).length;

  const submit = form.handleSubmit(async (v) => {
    setBusy(true);
    try {
      const result = await saveLog(
        {
          skillId,
          subSkillId: v.subSkillId || undefined,
          date: v.date,
          activity: v.activity,
          durationMin: v.duration === '' ? undefined : Number(v.duration),
          description: v.description,
          learning: v.learning,
          reflection: v.reflection,
          fields: v.fields,
          customFields: v.customFields,
          questId,
          evidence: evidenceItems.map(({ key: _key, ...draft }) => draft),
          customFieldTemplate: saveTemplate
            ? v.customFields.filter((f) => f.label.trim()).map((f) => ({ label: f.label, multiline: true }))
            : undefined,
        },
        log?.id,
      );
      onDone(result);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  });

  const reflectionHint = prompt ?? promptOfTheDay(skill, today);

  return (
    <form id="log-form" className="space-y-4" onSubmit={submit} noValidate>
      {journal.note ? (
        <p className="flex gap-2 rounded-xl border border-arcane-400/20 bg-arcane-500/8 p-3 text-sm text-ink-200">
          <Info size={18} className="mt-0.5 shrink-0 text-arcane-300" aria-hidden />
          {journal.note}
        </p>
      ) : null}

      <TextField
        label={journal.activityLabel}
        required
        maxLength={120}
        placeholder={journal.activityPlaceholder}
        error={errors.activity?.message}
        autoComplete="off"
        enterKeyHint="next"
        {...form.register('activity')}
        data-autofocus
      />

      <div className="grid grid-cols-2 gap-3">
        <TextField label="Fecha" type="date" max={today} required error={errors.date?.message} {...form.register('date')} />
        <TextField
          label={journal.durationLabel}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          placeholder="Ej.: 30"
          error={errors.duration?.message}
          {...form.register('duration')}
        />
      </div>

      {subSkills.length > 0 ? (
        <SelectField
          label="Subhabilidad (opcional)"
          options={subSkills.map((s) => ({ value: s.id, label: s.name }))}
          placeholder="Ninguna en particular"
          help="La XP del registro también cuenta para esta subhabilidad."
          {...form.register('subSkillId')}
        />
      ) : null}

      <TextAreaField
        label={journal.descriptionLabel}
        rows={2}
        maxLength={4000}
        placeholder={journal.descriptionPlaceholder}
        error={errors.description?.message}
        {...form.register('description')}
      />

      <TextAreaField
        label={journal.learningLabel}
        rows={3}
        maxLength={4000}
        placeholder={journal.learningPlaceholder}
        error={errors.learning?.message}
        help="Con tus palabras. Es lo que demuestra tu progreso."
        {...form.register('learning')}
      />

      <TextAreaField
        label={journal.reflectionLabel}
        rows={3}
        maxLength={4000}
        placeholder={journal.reflectionPlaceholder}
        error={errors.reflection?.message}
        help={<span>Pregunta guía: {reflectionHint}</span>}
        {...form.register('reflection')}
      />

      <XpPreview decision={decision} learnedChars={learnedChars} />

      {journal.fields.length > 0 ? (
        <fieldset className="space-y-3 rounded-2xl border border-arcane-400/15 p-3.5">
          <legend className="hud-label px-1.5">Campos de {skill.name}</legend>
          {journal.fields.map((f) =>
            f.multiline ? (
              <TextAreaField
                key={f.key}
                label={f.label}
                rows={2}
                maxLength={4000}
                placeholder={f.placeholder}
                help={f.helper}
                error={errors.fields?.[f.key]?.message}
                {...form.register(`fields.${f.key}`)}
              />
            ) : (
              <TextField
                key={f.key}
                label={f.label}
                maxLength={4000}
                placeholder={f.placeholder}
                help={f.helper}
                error={errors.fields?.[f.key]?.message}
                {...form.register(`fields.${f.key}`)}
              />
            ),
          )}
        </fieldset>
      ) : null}

      <fieldset className="space-y-3 rounded-2xl border border-arcane-400/15 p-3.5">
        <legend className="hud-label px-1.5">Campos personalizados</legend>
        {custom.fields.length === 0 ? (
          <p className="text-sm text-ink-400">Añade los datos que quieras seguir en {skill.name}: lugar, compañía, nivel de energía…</p>
        ) : null}
        {custom.fields.map((field, i) => (
          <div key={field.id} className="space-y-2 rounded-xl border border-arcane-400/15 bg-void-900/40 p-3">
            <div className="flex items-start gap-2">
              <TextField
                className="flex-1"
                label="Nombre del campo"
                maxLength={40}
                placeholder="Ej.: Lugar"
                autoComplete="off"
                error={errors.customFields?.[i]?.label?.message}
                {...form.register(`customFields.${i}.label`)}
              />
              <Button variant="ghost" size="sm" icon={X} className="mt-7" onClick={() => custom.remove(i)} aria-label={`Quitar el campo ${i + 1}`} />
            </div>
            <TextAreaField label="Contenido" rows={2} maxLength={2000} error={errors.customFields?.[i]?.value?.message} {...form.register(`customFields.${i}.value`)} />
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          icon={Plus}
          disabled={custom.fields.length >= MAX_CUSTOM_FIELDS_PER_LOG}
          onClick={() => custom.append({ label: '', value: '' }, { shouldFocus: true })}
        >
          Añadir campo
        </Button>
        {custom.fields.length > 0 || template.length > 0 ? (
          <Switch
            checked={saveTemplate}
            onChange={setSaveTemplate}
            label="Usar estos campos como plantilla"
            description={`Los próximos registros de ${skill.name} empezarán con estos campos${template.length ? ' (reemplaza la plantilla actual)' : ''}.`}
          />
        ) : null}
      </fieldset>

      <EvidenceEditor items={evidenceItems} onChange={setEvidenceItems} max={MAX_EVIDENCE_PER_LOG} />
    </form>
  );
}

function XpPreview({ decision, learnedChars }: { decision: ReturnType<typeof assessLogReward> | undefined; learnedChars: number }) {
  if (!decision) return null;
  const eligible = decision.eligible;
  const Icon = eligible ? Sparkles : decision.code === 'already_rewarded_log' ? CircleCheck : Info;
  return (
    <div
      className={cn(
        'flex gap-2.5 rounded-xl border p-3 text-sm',
        eligible ? 'border-aether-400/40 bg-aether-400/10 text-ink-100' : 'border-arcane-400/20 bg-void-900/50 text-ink-300',
      )}
    >
      <Icon size={18} className={cn('mt-0.5 shrink-0', eligible ? 'text-aether-300' : 'text-arcane-300')} aria-hidden />
      <div>
        <p aria-live="polite" className={cn('font-semibold', eligible ? 'text-aether-200' : 'text-ink-100')}>
          {eligible ? `+${decision.amount} XP al guardar` : decision.code === 'already_rewarded_log' ? 'XP ya otorgada' : 'Sin XP por ahora'}
        </p>
        <p className="mt-0.5">{decision.message}</p>
        {decision.code === 'not_enough_learning' ? (
          <p className="mt-1 text-xs text-ink-400">
            {Math.min(learnedChars, PROGRESSION.logMinLearningChars)} / {PROGRESSION.logMinLearningChars} caracteres
          </p>
        ) : null}
      </div>
    </div>
  );
}
