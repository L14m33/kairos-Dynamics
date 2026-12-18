import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, FileText, ImagePlus, Link2, NotebookPen } from 'lucide-react';
import { db } from '@/db/db';
import { cycleKeyFor } from '@/domain/questRules';
import { REQUIREMENT_KIND_LABELS } from '@/domain/questLabels';
import { SafeUrlSchema, type EvidenceKind, type EvidenceRequirement, type Quest } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addQuestEvidence } from '@/services/questService';
import { useOpenSession } from '@/hooks/useOpenSession';
import { Button } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { InlineLoading } from '@/components/ui/LoadingScreen';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { formatDay, isoToLocalDateKey } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { compressImage } from '@/lib/image';
import { truncate } from '@/lib/text';
import { cn } from '@/lib/cn';

const KIND_META: Record<EvidenceKind, { label: string; icon: typeof FileText }> = {
  text: { label: 'Texto', icon: FileText },
  link: { label: 'Enlace', icon: Link2 },
  image: { label: 'Imagen', icon: ImagePlus },
  log: { label: 'Registro', icon: NotebookPen },
};

interface AddEvidenceSheetProps {
  open: boolean;
  onClose: () => void;
  quest: Quest;
  requirement: EvidenceRequirement | null;
  /** Registros ya vinculados a esta misión (no se ofrecen otra vez). */
  linkedLogIds: string[];
  /** Abre el formulario del diario para registrar la actividad y vincularla. */
  onLogNow: () => void;
}

export function AddEvidenceSheet(props: AddEvidenceSheetProps) {
  const session = useOpenSession(props.open);
  return <AddEvidenceBody key={session} {...props} />;
}

function AddEvidenceBody({ open, onClose, quest, requirement, linkedLogIds, onLogNow }: AddEvidenceSheetProps) {
  const toast = useToast();
  const fixed = requirement && requirement.kind !== 'any' ? requirement.kind : null;
  const [kind, setKind] = useState<EvidenceKind>(fixed ?? 'text');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const min = requirement?.minChars ?? 0;

  const since = isoToLocalDateKey(quest.acceptedAt ?? quest.createdAt);
  const logs = useLiveQuery(async () => {
    if (kind !== 'log') return [];
    const list = await db.dailyLogs.where('[skillId+date]').between([quest.skillId, since], [quest.skillId, '\uffff'], true, true).toArray();
    return list
      .filter((l) => !linkedLogIds.includes(l.id) && (!quest.cycleKey || cycleKeyFor(quest.recurrence, l.date) === quest.cycleKey))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [kind, quest.skillId, since, quest.cycleKey, quest.recurrence, linkedLogIds.join(',')]);

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      setImage(await compressImage(file, { maxSize: 1280, maxBytes: 1_500_000 }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async () => {
    if (!requirement) return;
    setError(null);
    if (kind === 'text' && text.trim().length < Math.max(1, min)) return setError(min ? `Escribe al menos ${min} caracteres.` : 'Escribe el contenido de la evidencia.');
    if (kind === 'link') {
      const parsed = SafeUrlSchema.safeParse(url);
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Enlace inválido.');
    }
    if (kind === 'image' && !image) return setError('Elige una imagen.');
    if (kind === 'log' && !logId) return setError('Elige un registro del diario.');
    setBusy(true);
    try {
      await addQuestEvidence(quest.id, requirement.id, {
        kind,
        text: kind === 'text' ? text : undefined,
        url: kind === 'link' ? url.trim() : undefined,
        imageDataUrl: kind === 'image' ? (image ?? undefined) : undefined,
        linkedLogId: kind === 'log' ? (logId ?? undefined) : undefined,
        caption: kind === 'link' || kind === 'image' ? caption : undefined,
      });
      toast.push({ tone: 'success', title: 'Evidencia añadida', message: requirement.description });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const length = text.trim().length;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Añadir evidencia"
      description={requirement ? `${REQUIREMENT_KIND_LABELS[requirement.kind]} · ${requirement.description}` : undefined}
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} loading={busy} disabled={!requirement} className="flex-[2]">
            Añadir evidencia
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {!fixed ? (
          <ChoiceGroup<EvidenceKind>
            label="Tipo de evidencia"
            value={kind}
            onChange={(k) => {
              setKind(k);
              setError(null);
            }}
            className="grid grid-cols-4 gap-2"
            itemClassName="chip justify-center px-2"
            choices={(Object.keys(KIND_META) as EvidenceKind[]).map((k) => {
              const Icon = KIND_META[k].icon;
              return {
                value: k,
                label: KIND_META[k].label,
                render: () => (
                  <>
                    <Icon size={16} aria-hidden /> <span className="truncate">{KIND_META[k].label}</span>
                  </>
                ),
              };
            })}
          />
        ) : null}

        {kind === 'text' ? (
          <TextAreaField
            label="Contenido"
            required
            rows={7}
            maxLength={10000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            help={
              <span className={cn(min && length < min ? 'text-warn-300' : 'text-ink-400')}>
                {length} caracteres{min ? ` · mínimo ${min}` : ''}. Escribe con tus palabras: una evidencia copiada no demuestra aprendizaje.
              </span>
            }
          />
        ) : null}

        {kind === 'link' ? (
          <>
            <TextField label="Enlace" required type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            <TextField label="Qué muestra (opcional)" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </>
        ) : null}

        {kind === 'image' ? (
          <>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pickImage(e.target.files?.[0])} aria-label="Elegir imagen" />
            {image ? (
              <img src={image} alt="Vista previa de la evidencia" className="max-h-64 w-full rounded-xl border border-arcane-400/20 object-contain" />
            ) : null}
            <Button icon={ImagePlus} onClick={() => fileRef.current?.click()} loading={busy && !image} block>
              {image ? 'Cambiar imagen' : 'Elegir imagen'}
            </Button>
            <p className="field-help">Se comprime en tu dispositivo y no sale de él.</p>
            <TextField label="Descripción (opcional)" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </>
        ) : null}

        {kind === 'log' ? (
          <div>
            <p className="field-label">Registros de {SKILLS[quest.skillId].name} desde que aceptaste la misión</p>
            {logs === undefined ? (
              <InlineLoading label="Buscando registros" />
            ) : logs.length === 0 ? (
              <p className="rounded-xl border border-arcane-400/15 bg-void-900/50 p-3 text-sm text-ink-300">
                No hay registros disponibles. Registra la actividad en el diario y se vinculará a esta misión.
              </p>
            ) : (
              <div role="radiogroup" aria-label="Elige un registro" className="space-y-2">
                {logs.map((l) => (
                  <label
                    key={l.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-xl border p-3',
                      logId === l.id ? 'border-arcane-400/70 bg-arcane-500/10' : 'border-arcane-400/15 bg-void-900/50',
                    )}
                  >
                    <input type="radio" name="log" className="mt-1 size-5 accent-arcane-500" checked={logId === l.id} onChange={() => setLogId(l.id)} />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink-100">{l.activity}</span>
                      <span className="block text-xs text-ink-400">{formatDay(l.date)}</span>
                      {l.learning ? <span className="mt-1 block text-sm text-ink-300">{truncate(l.learning, 120)}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <Button icon={NotebookPen} className="mt-3" block onClick={onLogNow}>
              Registrar ahora y vincular
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="flex gap-2 rounded-xl border border-danger-400/40 bg-danger-400/10 p-3 text-sm text-danger-300">
            <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
