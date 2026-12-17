import { useId, useRef, useState } from 'react';
import { Check, ImagePlus, Trash2 } from 'lucide-react';
import { SIGILS, type Avatar } from '@/domain/schemas';
import { SIGIL_ICONS, SIGIL_LABELS } from '@/components/icons';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { Button } from '@/components/ui/Button';
import { compressImage } from '@/lib/image';
import { cn } from '@/lib/cn';
import { avatarGradient, PlayerAvatar } from './PlayerAvatar';

export const AVATAR_HUES: Array<{ hue: number; label: string }> = [
  { hue: 222, label: 'Azul eléctrico' },
  { hue: 196, label: 'Cian' },
  { hue: 168, label: 'Aqua' },
  { hue: 246, label: 'Índigo' },
  { hue: 266, label: 'Violeta' },
  { hue: 290, label: 'Púrpura' },
  { hue: 325, label: 'Magenta' },
  { hue: 42, label: 'Oro' },
];

interface AvatarPickerProps {
  value: Avatar;
  onChange: (avatar: Avatar) => void;
  name: string;
  allowImage?: boolean;
}

/** Selector de avatar: sigilo, color y (opcional) una imagen propia comprimida en el dispositivo. */
export function AvatarPicker({ value, onChange, name, allowImage = false }: AvatarPickerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const imageDataUrl = await compressImage(file, { maxSize: 256, square: true, quality: 0.85, maxBytes: 200_000 });
      onChange({ ...value, imageDataUrl });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo procesar la imagen.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <PlayerAvatar avatar={value} name={name || 'Jugador'} size="lg" />
        <div className="min-w-0 text-sm text-ink-300">
          <p className="font-hud text-xs font-semibold uppercase tracking-[0.14em] text-arcane-300">Vista previa</p>
          <p className="mt-1">
            El sigilo representa tu estilo de juego.{allowImage ? ' También puedes usar una imagen propia.' : ' Puedes cambiarlo cuando quieras desde PROFILE.'}
          </p>
        </div>
      </div>

      <div>
        <p className="field-label" id={`${inputId}-sigil`}>
          Sigilo
        </p>
        <ChoiceGroup
          label="Sigilo"
          value={value.sigil}
          onChange={(sigil) => onChange({ ...value, sigil })}
          className="grid grid-cols-6 gap-2"
          itemClassName="rounded-xl"
          choices={SIGILS.map((s) => {
            const Icon = SIGIL_ICONS[s];
            return {
              value: s,
              label: SIGIL_LABELS[s],
              render: (selected: boolean) => (
                <span
                  className={cn(
                    'grid aspect-square min-h-11 place-items-center rounded-xl border transition-colors',
                    selected
                      ? 'border-aether-400 bg-arcane-500/25 text-white shadow-[0_0_16px_-4px_rgb(63_216_255/0.8)]'
                      : 'border-arcane-400/20 bg-void-850/70 text-ink-300 hover:border-arcane-400/45',
                  )}
                >
                  <Icon size={22} aria-hidden />
                </span>
              ),
            };
          })}
        />
      </div>

      <div>
        <p className="field-label">Color</p>
        <ChoiceGroup
          label="Color del avatar"
          value={value.hue}
          onChange={(hue) => onChange({ ...value, hue })}
          className="grid grid-cols-8 gap-2"
          itemClassName="rounded-full"
          choices={AVATAR_HUES.map(({ hue, label }) => ({
            value: hue,
            label,
            render: (selected: boolean) => (
              <span
                className={cn(
                  'grid aspect-square min-h-9 place-items-center rounded-full border-2 transition-transform',
                  selected ? 'scale-105 border-white' : 'border-transparent',
                )}
                style={{ background: avatarGradient(hue, 150) }}
              >
                {selected ? <Check size={16} className="text-white drop-shadow" aria-hidden /> : null}
              </span>
            ),
          }))}
        />
      </div>

      {allowImage ? (
        <div>
          <p className="field-label">Imagen propia (opcional)</p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <Button variant="secondary" size="sm" icon={ImagePlus} loading={busy} onClick={() => fileRef.current?.click()}>
              {value.imageDataUrl ? 'Cambiar imagen' : 'Subir imagen'}
            </Button>
            {value.imageDataUrl ? (
              <Button variant="ghost" size="sm" icon={Trash2} onClick={() => onChange({ ...value, imageDataUrl: undefined })}>
                Quitar imagen
              </Button>
            ) : null}
          </div>
          <p className="field-help">Se recorta en cuadrado y se guarda comprimida solo en este dispositivo.</p>
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
