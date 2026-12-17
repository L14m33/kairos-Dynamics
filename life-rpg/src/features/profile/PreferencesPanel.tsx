import { Gauge, Palette, Volume2 } from 'lucide-react';
import type { Pace, UserSettings } from '@/domain/schemas';
import { PACES } from '@/domain/schemas';
import { PACE_LABELS } from '@/domain/progression';
import { updateSettings, type SettingsPatch } from '@/services/settingsService';
import { Panel } from '@/components/ui/Panel';
import { Switch } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { useToast } from '@/components/ui/Toast';
import { playSound } from '@/lib/sound';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/cn';

const MOTION_OPTIONS: Array<{ value: UserSettings['motion']; label: string }> = [
  { value: 'system', label: 'Según el sistema' },
  { value: 'reduce', label: 'Reducido' },
  { value: 'full', label: 'Completo' },
];
const TEXT_OPTIONS: Array<{ value: UserSettings['textScale']; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Grande' },
  { value: 'xl', label: 'Muy grande' },
];

function chip(label: string) {
  return (selected: boolean) => (
    <span className="chip" data-active={selected}>
      {label}
    </span>
  );
}

export function PreferencesPanel({ settings }: { settings: UserSettings }) {
  const toast = useToast();
  const save = async (patch: SettingsPatch) => {
    try {
      await updateSettings(patch);
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo guardar el ajuste', message: errorMessage(e) });
    }
  };

  return (
    <>
      <Panel title="Preferencias visuales" icon={Palette}>
        <div className="space-y-4">
          <Switch
            checked={settings.particles}
            onChange={(particles) => void save({ particles })}
            label="Partículas mágicas"
            description="Partículas de fondo. Se desactivan solas con movimiento reducido."
          />
          <div>
            <p className="field-label">Animaciones</p>
            <ChoiceGroup
              label="Animaciones"
              value={settings.motion}
              onChange={(motion) => void save({ motion })}
              className="flex flex-wrap gap-2"
              itemClassName="rounded-full"
              choices={MOTION_OPTIONS.map((o) => ({ value: o.value, label: o.label, render: chip(o.label) }))}
            />
          </div>
          <div>
            <p className="field-label">Tamaño del texto</p>
            <ChoiceGroup
              label="Tamaño del texto"
              value={settings.textScale}
              onChange={(textScale) => void save({ textScale })}
              className="flex flex-wrap gap-2"
              itemClassName="rounded-full"
              choices={TEXT_OPTIONS.map((o) => ({ value: o.value, label: o.label, render: chip(o.label) }))}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Sonido" icon={Volume2}>
        <div className="space-y-4">
          <Switch
            checked={settings.sound.enabled}
            onChange={(enabled) => void save({ sound: { ...settings.sound, enabled } })}
            label="Efectos de sonido"
            description="Suenan al completar misiones, subir de nivel y desbloquear logros."
          />
          <div className={cn(!settings.sound.enabled && 'opacity-50')}>
            <label htmlFor="volume" className="field-label">
              Volumen: {Math.round(settings.sound.volume * 100)} %
            </label>
            <div className="flex items-center gap-3">
              <input
                id="volume"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(settings.sound.volume * 100)}
                disabled={!settings.sound.enabled}
                onChange={(e) => void save({ sound: { ...settings.sound, volume: Number(e.target.value) / 100 } })}
                className="h-11 flex-1 accent-arcane-500"
              />
              <Button size="sm" variant="secondary" disabled={!settings.sound.enabled} onClick={() => playSound('levelUp', settings.sound.volume)}>
                Probar
              </Button>
            </div>
          </div>
        </div>
      </Panel>

      <Panel title="Ritmo de progresión" icon={Gauge}>
        <p className="mb-3 text-sm text-ink-400">
          Cambia la XP que pide cada nivel. Tu XP acumulada no cambia: los niveles se recalculan a partir de ella.
        </p>
        <ChoiceGroup
          label="Ritmo de progresión"
          value={settings.progressionPace}
          onChange={(progressionPace: Pace) => void save({ progressionPace })}
          className="grid gap-2 sm:grid-cols-3"
          itemClassName="rounded-xl text-left"
          choices={PACES.map((pace) => ({
            value: pace,
            label: PACE_LABELS[pace].label,
            render: (selected: boolean) => (
              <span
                className={cn(
                  'block rounded-xl border p-3 transition-colors',
                  selected ? 'border-arcane-400 bg-arcane-500/18 shadow-[0_0_16px_-6px_rgb(59_134_255/0.9)]' : 'border-arcane-400/18 bg-void-900/40',
                )}
              >
                <span className="block font-semibold text-ink-50">{PACE_LABELS[pace].label}</span>
                <span className="mt-0.5 block text-sm text-ink-400">{PACE_LABELS[pace].description}</span>
              </span>
            ),
          }))}
        />
      </Panel>
    </>
  );
}
