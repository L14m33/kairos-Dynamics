import { useState } from 'react';
import { useParams } from 'react-router';
import { CircleAlert, CircleCheck, CircleDot, CircleX, ClipboardCheck, FileQuestion, ListChecks, Paperclip, Sparkles } from 'lucide-react';
import { PROGRESSION } from '@/domain/progression';
import { REQUIREMENT_KIND_LABELS } from '@/domain/questLabels';
import { requirementStates } from '@/domain/questRules';
import type { CriterionLevel, Question, Quest } from '@/domain/schemas';
import { evaluateQuest, type EvaluateResult } from '@/services/questService';
import { useCelebrate } from '@/hooks/useCelebrate';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { EmptyState } from '@/components/ui/EmptyState';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Panel } from '@/components/ui/Panel';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { truncate } from '@/lib/text';
import { useQuestDetail, type QuestDetailData } from './useQuests';

type Step = 'questions' | 'check' | 'rubric' | 'result';
type Response = number | boolean | string;

const LEVELS: Array<{ value: CriterionLevel; label: string; icon: typeof CircleCheck; iconClass: string }> = [
  { value: 'met', label: 'Cumplido', icon: CircleCheck, iconClass: 'text-success-400' },
  { value: 'partial', label: 'Parcial', icon: CircleDot, iconClass: 'text-warn-400' },
  { value: 'not_met', label: 'No cumplido', icon: CircleX, iconClass: 'text-danger-400' },
];

export default function QuestEvaluatePage() {
  const { questId } = useParams();
  const data = useQuestDetail(questId);
  const [frozen, setFrozen] = useState<QuestDetailData | null>(null);
  // Se congela la misión al empezar: el resultado se sigue mostrando aunque cambie su estado.
  if (data && !frozen && data.quest.status === 'submitted') setFrozen(data);

  if (data === undefined && !frozen) return <InlineLoading label="Cargando evaluación" />;
  if (!frozen) {
    if (data === null) {
      return (
        <div className="page">
          <PageHeader title="Misión no encontrada" back="/quests" />
          <EmptyState icon={FileQuestion} title="Esta misión ya no existe" action={<ButtonLink to="/quests">Volver al tablero</ButtonLink>} />
        </div>
      );
    }
    return (
      <div className="page">
        <PageHeader title="Evaluación" back={`/quests/${questId}`} />
        <EmptyState icon={ClipboardCheck} title="Esta misión no está entregada" action={<ButtonLink to={`/quests/${questId}`}>Ver misión</ButtonLink>}>
          Solo se evalúan misiones entregadas con su evidencia completa.
        </EmptyState>
      </div>
    );
  }
  return <Evaluation data={frozen} />;
}

function Evaluation({ data }: { data: QuestDetailData }) {
  const { quest } = data;
  const celebrate = useCelebrate();
  const questions = quest.assessment?.questions ?? [];
  const openQuestions = questions.filter((q): q is Extract<Question, { type: 'open' }> => q.type === 'open');
  const [step, setStep] = useState<Step>(questions.length ? 'questions' : 'rubric');
  const [answers, setAnswers] = useState<Record<string, Response>>({});
  const [covered, setCovered] = useState<Record<string, number[]>>({});
  const [levels, setLevels] = useState<Record<string, CriterionLevel>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EvaluateResult | null>(null);

  const steps: Step[] = [...(questions.length ? (['questions'] as Step[]) : []), ...(openQuestions.length ? (['check'] as Step[]) : []), 'rubric', 'result'];
  const stepLabels: Record<Step, string> = { questions: 'Preguntas', check: 'Revisión', rubric: 'Rúbrica', result: 'Resultado' };
  const go = (next: Step) => {
    setError(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const continueFromQuestions = () => {
    const unanswered = questions.findIndex((q) => q.type !== 'open' && answers[q.id] === undefined);
    if (unanswered >= 0) return setError(`Responde la pregunta ${unanswered + 1} antes de continuar.`);
    go(openQuestions.length ? 'check' : 'rubric');
  };

  const submit = async () => {
    const missing = quest.criteria.findIndex((c) => !levels[c.id]);
    if (missing >= 0) return setError(`Valora el criterio ${missing + 1}: «${truncate(quest.criteria[missing]!.text, 60)}».`);
    setBusy(true);
    setError(null);
    try {
      const out = await evaluateQuest(quest.id, {
        criteria: quest.criteria.map((c) => ({ criterionId: c.id, level: levels[c.id]!, note: notes[c.id] })),
        answers: questions.map((q) => ({ questionId: q.id, response: answers[q.id] ?? (q.type === 'open' ? '' : -1), keyPointsCovered: covered[q.id] })),
        comment,
      });
      setResult(out);
      go('result');
      celebrate(out.events);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const index = steps.indexOf(step);

  return (
    <div className="page">
      <PageHeader kicker="[ EVALUATION ]" title={quest.title} back={`/quests/${quest.id}`} />
      <ol className="mb-4 flex gap-2" aria-label="Pasos de la evaluación">
        {steps.map((s, i) => (
          <li key={s} className="min-w-0 flex-1" aria-current={s === step ? 'step' : undefined}>
            <span className={cn('block h-1.5 rounded-full', i <= index ? 'bg-aether-400' : 'bg-void-600')} aria-hidden />
            <span className={cn('mt-1 block truncate text-xs', s === step ? 'font-semibold text-aether-300' : 'text-ink-400')}>{stepLabels[s]}</span>
          </li>
        ))}
      </ol>

      {step === 'questions' ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-300">
            Responde sin consultar fuentes. Las preguntas cerradas se corrigen automáticamente; las abiertas las revisarás tú con sus puntos clave.
          </p>
          {questions.map((q, i) => (
            <QuestionCard key={q.id} question={q} index={i} total={questions.length} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          ))}
          <StepError error={error} />
          <Button variant="primary" block onClick={continueFromQuestions}>
            Continuar
          </Button>
        </div>
      ) : null}

      {step === 'check' ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-300">Compara cada respuesta abierta con los puntos clave y marca solo los que tu respuesta realmente cubre.</p>
          {openQuestions.map((q) => {
            const text = String(answers[q.id] ?? '').trim();
            const enough = text.length >= PROGRESSION.openAnswerMinChars;
            return (
              <Panel key={q.id} title={q.prompt} headingLevel={3}>
                <p className="whitespace-pre-line rounded-lg border border-arcane-400/15 bg-void-900/60 p-3 text-sm text-ink-100">{text || 'Sin respuesta.'}</p>
                {!enough ? (
                  <p className="mt-2 text-sm text-warn-300">Respuesta demasiado corta (mínimo {PROGRESSION.openAnswerMinChars} caracteres): no puntúa.</p>
                ) : null}
                <fieldset className="mt-3" disabled={!enough}>
                  <legend className="field-label">Puntos clave</legend>
                  <ul className="space-y-2">
                    {q.keyPoints.map((k, ki) => (
                      <li key={ki}>
                        <label className={cn('flex min-h-11 items-start gap-3 text-sm', enough ? 'text-ink-100' : 'text-ink-500')}>
                          <input
                            type="checkbox"
                            className="mt-0.5 size-5 shrink-0 accent-success-400"
                            checked={(covered[q.id] ?? []).includes(ki)}
                            onChange={(e) =>
                              setCovered((c) => {
                                const set = new Set(c[q.id] ?? []);
                                if (e.target.checked) set.add(ki);
                                else set.delete(ki);
                                return { ...c, [q.id]: [...set] };
                              })
                            }
                          />
                          {k}
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              </Panel>
            );
          })}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => go('questions')} className="flex-1">
              Atrás
            </Button>
            <Button variant="primary" onClick={() => go('rubric')} className="flex-[2]">
              Continuar a la rúbrica
            </Button>
          </div>
        </div>
      ) : null}

      {step === 'rubric' ? (
        <div className="space-y-4">
          <EvidenceReview data={data} />
          <Panel title="Rúbrica" icon={ListChecks}>
            <p className="mb-3 text-sm text-ink-300">
              Para aprobar necesitas {quest.passThreshold}/100 y cumplir por completo los criterios obligatorios.
              {questions.length ? ' La nota combina el examen (70 %) y esta rúbrica (30 %).' : ''}
            </p>
            <ol className="space-y-4">
              {quest.criteria.map((c, i) => (
                <li key={c.id} className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3">
                  <p className="text-sm text-ink-100">
                    <span className="text-ink-400">{i + 1}. </span>
                    {c.text}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    Peso {c.weight}
                    {c.required ? <span className="text-warn-300"> · obligatorio</span> : null}
                  </p>
                  <ChoiceGroup<CriterionLevel>
                    label={`Valoración del criterio ${i + 1}`}
                    value={levels[c.id] ?? ('' as CriterionLevel)}
                    onChange={(v) => setLevels((l) => ({ ...l, [c.id]: v }))}
                    className="mt-3 grid grid-cols-3 gap-2"
                    itemClassName="chip min-h-14 flex-col justify-center gap-1 rounded-xl px-1.5 py-2 text-center text-xs leading-tight whitespace-normal"
                    choices={LEVELS.map((l) => ({
                      value: l.value,
                      label: l.label,
                      render: () => (
                        <>
                          <l.icon size={18} className={cn('shrink-0', l.iconClass)} aria-hidden />
                          <span>{l.label}</span>
                        </>
                      ),
                    }))}
                  />
                  <TextField
                    label="Nota (opcional)"
                    className="mt-3"
                    maxLength={500}
                    value={notes[c.id] ?? ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                  />
                </li>
              ))}
            </ol>
            <TextAreaField label="Comentario sobre tu entrega (opcional)" className="mt-4" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
            <p className="mt-3 flex gap-2 text-sm text-ink-300">
              <CircleAlert size={16} className="mt-0.5 shrink-0 text-aether-400" aria-hidden />
              Evalúa con honestidad. En modo local THE SYSTEM no puede revisar tu trabajo por ti: la XP debe reflejar aprendizaje real.
            </p>
          </Panel>
          <StepError error={error} />
          <div className="flex gap-2">
            {questions.length ? (
              <Button variant="ghost" onClick={() => go(openQuestions.length ? 'check' : 'questions')} className="flex-1">
                Atrás
              </Button>
            ) : null}
            <Button variant="primary" icon={ClipboardCheck} loading={busy} onClick={submit} className="flex-[2]">
              Enviar evaluación
            </Button>
          </div>
        </div>
      ) : null}

      {step === 'result' && result ? <ResultView result={result} quest={quest} /> : null}
    </div>
  );
}

function StepError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex gap-2 rounded-xl border border-danger-400/40 bg-danger-400/10 p-3 text-sm text-danger-300">
      <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> {error}
    </p>
  );
}

function QuestionCard({ question: q, index, total, value, onChange }: { question: Question; index: number; total: number; value: Response | undefined; onChange: (v: Response) => void }) {
  const name = `q-${q.id}`;
  return (
    <Panel headingLevel={3} title={`Pregunta ${index + 1} de ${total} · ${q.points} ${q.points === 1 ? 'punto' : 'puntos'}`}>
      <p id={`${name}-prompt`} className="text-[0.95rem] text-ink-50">
        {q.prompt}
      </p>
      {q.type === 'multiple_choice' ? (
        <div role="radiogroup" aria-labelledby={`${name}-prompt`} className="mt-3 space-y-2">
          {q.options.map((o, oi) => (
            <label
              key={oi}
              className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm', value === oi ? 'border-arcane-400/70 bg-arcane-500/10 text-ink-50' : 'border-arcane-400/15 bg-void-900/50 text-ink-100')}
            >
              <input type="radio" name={name} className="size-5 shrink-0 accent-arcane-500" checked={value === oi} onChange={() => onChange(oi)} /> {o}
            </label>
          ))}
        </div>
      ) : null}
      {q.type === 'true_false' ? (
        <div role="radiogroup" aria-labelledby={`${name}-prompt`} className="mt-3 grid grid-cols-2 gap-2">
          {[true, false].map((v) => (
            <label
              key={String(v)}
              className={cn('flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold', value === v ? 'border-arcane-400/70 bg-arcane-500/10 text-ink-50' : 'border-arcane-400/15 bg-void-900/50 text-ink-100')}
            >
              <input type="radio" name={name} className="size-5 accent-arcane-500" checked={value === v} onChange={() => onChange(v)} /> {v ? 'Verdadero' : 'Falso'}
            </label>
          ))}
        </div>
      ) : null}
      {q.type === 'open' ? (
        <TextAreaField
          label="Tu respuesta"
          className="mt-3"
          rows={5}
          maxLength={5000}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          help={`${typeof value === 'string' ? value.trim().length : 0} caracteres · mínimo ${PROGRESSION.openAnswerMinChars} para puntuar.`}
        />
      ) : null}
    </Panel>
  );
}

function EvidenceReview({ data }: { data: QuestDetailData }) {
  const { quest, evidence, linkedLogs } = data;
  if (!quest.evidenceRequirements.length) return null;
  const states = requirementStates(quest, evidence);
  return (
    <Panel title="Tu evidencia" icon={Paperclip}>
      <p className="mb-3 text-sm text-ink-300">Revísala antes de valorar cada criterio.</p>
      <ul className="space-y-3">
        {states.map(({ requirement, evidence: items }) => (
          <li key={requirement.id}>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">
              {REQUIREMENT_KIND_LABELS[requirement.kind]} · {requirement.description}
            </p>
            <ul className="mt-1 space-y-1.5">
              {items.map((e) => (
                <li key={e.id} className="rounded-lg border border-arcane-400/10 bg-void-900/60 p-2.5 text-sm text-ink-100">
                  {e.kind === 'text' ? <details><summary className="cursor-pointer">{truncate(e.text ?? '', 160)}</summary><p className="mt-2 whitespace-pre-line text-ink-200">{e.text}</p></details> : null}
                  {e.kind === 'link' ? (
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="break-all text-arcane-300 underline-offset-2 hover:underline">
                      {e.url}
                    </a>
                  ) : null}
                  {e.kind === 'image' && e.imageDataUrl ? <img src={e.imageDataUrl} alt={e.caption ?? 'Imagen de evidencia'} className="max-h-48 rounded-md object-contain" /> : null}
                  {e.kind === 'log' ? (
                    (() => {
                      const log = e.linkedLogId ? linkedLogs.get(e.linkedLogId) : undefined;
                      return log ? (
                        <div>
                          <p className="font-semibold">{log.activity}</p>
                          {log.learning ? <p className="mt-1 text-ink-300">Aprendizaje: {log.learning}</p> : null}
                          {log.reflection ? <p className="mt-1 text-ink-300">Reflexión: {log.reflection}</p> : null}
                        </div>
                      ) : (
                        'Registro no disponible'
                      );
                    })()
                  ) : null}
                  {e.caption ? <p className="mt-1 text-xs text-ink-400">{e.caption}</p> : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ResultView({ result, quest }: { result: EvaluateResult; quest: Quest }) {
  const { evaluation } = result;
  const questions = new Map((quest.assessment?.questions ?? []).map((q) => [q.id, q]));
  return (
    <div className="space-y-4">
      <Panel variant="system" corners className="text-center">
        <p className="system-banner text-sm">{evaluation.passed ? '[ QUEST COMPLETED ]' : '[ EVALUATION RESULT ]'}</p>
        <p className={cn('mt-3 font-hud text-5xl font-semibold', evaluation.passed ? 'text-success-300' : 'text-warn-300')}>
          {evaluation.score}
          <span className="text-2xl text-ink-400">/100</span>
        </p>
        <p className="mt-1 text-sm text-ink-300">Mínimo para aprobar: {quest.passThreshold}</p>
        {evaluation.passed ? (
          <p className="mt-3 inline-flex items-center gap-1.5 font-hud text-xl font-semibold text-aether-300">
            <Sparkles size={18} aria-hidden /> +{evaluation.xpGranted} XP
          </p>
        ) : (
          <p className="mt-3 text-sm text-ink-200">Sin XP esta vez. La misión vuelve a EN CURSO para que mejores tu entrega.</p>
        )}
      </Panel>

      <Panel title="Retroalimentación">
        <p className="whitespace-pre-line text-sm text-ink-100">{evaluation.feedback}</p>
        <p className="mt-3 text-xs text-ink-400">Generada en el dispositivo con reglas deterministas a partir de tu rúbrica y tus respuestas (no es IA).</p>
      </Panel>

      {evaluation.answers.length ? (
        <Panel title="Respuestas">
          <ul className="space-y-2">
            {evaluation.answers.map((a, i) => {
              const q = questions.get(a.questionId);
              const ok = q?.type === 'open' ? a.earned >= a.max : !!a.correct;
              const partial = q?.type === 'open' && a.earned > 0 && a.earned < a.max;
              return (
                <li key={a.questionId} className="flex items-start gap-2.5 text-sm">
                  {ok ? (
                    <CircleCheck size={18} className="mt-0.5 shrink-0 text-success-400" aria-label="Correcta" />
                  ) : (
                    <CircleX size={18} className={cn('mt-0.5 shrink-0', partial ? 'text-warn-300' : 'text-danger-300')} aria-label={partial ? 'Parcial' : 'Incorrecta'} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-ink-100">
                      {i + 1}. {q?.prompt ?? 'Pregunta'}
                    </p>
                    <p className="text-xs text-ink-400">
                      {a.earned} de {a.max} {a.max === 1 ? 'punto' : 'puntos'}
                      {/* Tras aprobar se muestra la respuesta correcta; tras suspender no se revela, para que el reintento mida aprendizaje. */}
                      {evaluation.passed && !ok && q?.type === 'multiple_choice' ? ` · correcta: ${q.options[q.correctIndex]}` : ''}
                      {evaluation.passed && !ok && q?.type === 'true_false' ? ` · correcta: ${q.correct ? 'verdadero' : 'falso'}` : ''}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          {!evaluation.passed ? <p className="mt-3 text-xs text-ink-400">Las respuestas correctas no se muestran hasta que apruebes: repasa y vuelve a intentarlo.</p> : null}
        </Panel>
      ) : null}

      <div className="flex gap-2">
        <ButtonLink to={`/quests/${quest.id}`} variant={evaluation.passed ? 'secondary' : 'primary'} className="flex-1">
          Ver misión
        </ButtonLink>
        <ButtonLink to="/quests" variant={evaluation.passed ? 'primary' : 'secondary'} className="flex-1">
          Ir al tablero
        </ButtonLink>
      </div>
    </div>
  );
}
