import { useId, useRef, useState } from 'react';
import { FileText, ImagePlus, Link2, Plus, X } from 'lucide-react';
import { SafeUrlSchema } from '@/domain/schemas';
import type { EvidenceDraft } from '@/services/logService';
import { Button } from '@/components/ui/Button';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { compressImage } from '@/lib/image';
import { errorMessage } from '@/lib/errors';
import { uid } from '@/lib/ids';
import { truncate } from '@/lib/text';

export interface EvidenceItem extends EvidenceDraft {
  /** Clave local para la lista (las evidencias nuevas aún no tienen id). */
  key: string;
}

type Mode = 'text' | 'link' | 'image' | null;

const KIND_META = {
  text: { icon: FileText, label: 'Texto' },
  link: { icon: Link2, label: 'Enlace' },
  image: { icon: ImagePlus, label: 'Imagen' },
} as const;

export function toEvidenceItem(e: EvidenceDraft): EvidenceItem {
  return { ...e, key: e.id ?? uid() };
}

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

interface EvidenceEditorProps {
  items: EvidenceItem[];
  onChange: (items: EvidenceItem[]) => void;
  max: number;
  disabled?: boolean;
}

/** Evidencias opcionales: notas, enlaces o imágenes (comprimidas en el dispositivo). */
export function EvidenceEditor({ items, onChange, max, disabled }: EvidenceEditorProps) {
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const groupId = useId();
  const full = items.length >= max;

  const reset = () => {
    setMode(null);
    setText('');
    setUrl('');
    setCaption('');
    setImage(null);
    setError(null);
  };

  const add = (draft: EvidenceDraft) => {
    onChange([...items, toEvidenceItem(draft)]);
    reset();
  };

  const submit = () => {
    if (mode === 'text') {
      if (text.trim().length < 3) return setError('Escribe al menos 3 caracteres.');
      add({ kind: 'text', text: text.trim() });
    } else if (mode === 'link') {
      const parsed = SafeUrlSchema.safeParse(url);
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Enlace inválido');
      add({ kind: 'link', url: parsed.data, caption: caption.trim() || undefined });
    } else if (mode === 'image') {
      if (!image) return setError('Elige una imagen.');
      add({ kind: 'image', imageDataUrl: image, caption: caption.trim() || undefined });
    }
  };

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      setImage(await compressImage(file, { maxSize: 1280, maxBytes: 1_500_000 }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const open = (next: Exclude<Mode, null>) => {
    reset();
    setMode(next);
    if (next === 'image') fileRef.current?.click();
  };

  return (
    <div role="group" aria-labelledby={`${groupId}-label`}>
      <p id={`${groupId}-label`} className="field-label">
        Evidencia (opcional)
      </p>
      <p className="field-help -mt-1 mb-2">Notas, un enlace o una foto que respalden lo que hiciste. Hasta {max}.</p>

      {items.length > 0 ? (
        <ul className="mb-3 space-y-2">
          {items.map((item) => {
            const Icon = KIND_META[item.kind].icon;
            return (
              <li key={item.key} className="flex items-center gap-3 rounded-xl border border-arcane-400/20 bg-void-900/60 p-2.5">
                {item.kind === 'image' && item.imageDataUrl ? (
                  <img src={item.imageDataUrl} alt={item.caption ?? 'Imagen adjunta'} className="size-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-arcane-500/10 text-arcane-300" aria-hidden>
                    <Icon size={20} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">{KIND_META[item.kind].label}</p>
                  <p className="truncate text-sm text-ink-100">
                    {item.kind === 'text' ? truncate(item.text ?? '', 90) : item.kind === 'link' ? hostOf(item.url ?? '') : (item.caption ?? 'Imagen')}
                  </p>
                  {item.kind === 'link' && item.caption ? <p className="truncate text-xs text-ink-400">{item.caption}</p> : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  disabled={disabled}
                  onClick={() => onChange(items.filter((i) => i.key !== item.key))}
                  aria-label={`Quitar evidencia: ${KIND_META[item.kind].label}`}
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void pickImage(e.target.files?.[0])}
      />

      {mode === null ? (
        full ? (
          <p className="text-sm text-ink-400">Alcanzaste el máximo de {max} evidencias.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(Object.keys(KIND_META) as Array<keyof typeof KIND_META>).map((kind) => {
              const Icon = KIND_META[kind].icon;
              return (
                <button key={kind} type="button" className="chip" onClick={() => open(kind)} disabled={disabled}>
                  <Icon size={16} aria-hidden /> {KIND_META[kind].label}
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div
          className="space-y-3 rounded-xl border border-arcane-400/25 bg-void-900/50 p-3"
          onKeyDown={(e) => {
            // Enter en un campo de una línea añade la evidencia en lugar de enviar el registro.
            if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              submit();
            }
          }}
        >
          {mode === 'text' ? (
            <TextAreaField
              label="Nota de evidencia"
              rows={3}
              maxLength={4000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ej.: Resolví los 10 ejercicios del capítulo 4."
              autoFocus
            />
          ) : null}
          {mode === 'link' ? (
            <>
              <TextField
                label="Enlace"
                type="url"
                inputMode="url"
                autoComplete="off"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                autoFocus
              />
              <TextField label="Descripción (opcional)" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
            </>
          ) : null}
          {mode === 'image' ? (
            <div className="space-y-3">
              {image ? (
                <img src={image} alt="Vista previa de la imagen" className="max-h-48 w-full rounded-lg object-contain" />
              ) : (
                <p className="text-sm text-ink-300">{processing ? 'Procesando imagen…' : 'Elige una imagen PNG, JPG o WebP. Se comprime en tu dispositivo.'}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={ImagePlus} loading={processing} onClick={() => fileRef.current?.click()}>
                  {image ? 'Cambiar imagen' : 'Elegir imagen'}
                </Button>
              </div>
              {image ? <TextField label="Descripción (opcional)" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} /> : null}
            </div>
          ) : null}
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={reset}>
              Cancelar
            </Button>
            <Button size="sm" variant="primary" icon={Plus} onClick={submit} disabled={processing}>
              Añadir evidencia
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
