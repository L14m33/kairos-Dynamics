import { useState } from 'react';
import { CircleCheck, CircleX, Cpu, PlugZap, ShieldAlert, Wifi } from 'lucide-react';
import type { UserSettings } from '@/domain/schemas';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { updateSettings } from '@/services/settingsService';
import { testRemoteConnection } from '@/services/systemService';
import { checkEndpoint, PROTOCOL } from '@/system/remoteProvider';
import { Button } from '@/components/ui/Button';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import { Switch, TextField } from '@/components/ui/Field';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';

type Mode = UserSettings['system']['mode'];

const MODES: Array<{ value: Mode; title: string; description: string; icon: typeof Cpu }> = [
  { value: 'local', title: 'Modo local', description: 'Reglas y plantillas incluidas en la app. Sin IA y sin conexión.', icon: Cpu },
  { value: 'remote', title: 'Proxy de IA propio', description: 'Tu servidor guarda la API key y llama al proveedor de IA.', icon: PlugZap },
];

/** Configuración de THE SYSTEM: modo local o proxy remoto. La app nunca guarda una API key. */
export function SystemSettingsPanel({ settings }: { settings: UserSettings }) {
  const toast = useToast();
  const saved = settings.system;
  const [mode, setMode] = useState<Mode>(saved.mode);
  const [endpoint, setEndpoint] = useState(saved.endpoint ?? '');
  const [timeoutSec, setTimeoutSec] = useState(String(Math.round(saved.timeoutMs / 1000)));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);

  const check = checkEndpoint(endpoint);
  const seconds = Number(timeoutSec);
  const timeoutError = Number.isInteger(seconds) && seconds >= 2 && seconds <= 120 ? undefined : 'Entre 2 y 120 segundos.';
  const endpointError = mode === 'remote' && touched && !check.ok ? check.error : undefined;
  const dirty =
    mode !== saved.mode || endpoint.trim() !== (saved.endpoint ?? '') || (!timeoutError && seconds * 1000 !== saved.timeoutMs);

  const save = async () => {
    setTouched(true);
    if (mode === 'remote' && !check.ok) return;
    if (timeoutError) return;
    setSaving(true);
    try {
      await updateSettings({
        system: {
          ...saved,
          mode,
          endpoint: check.ok ? check.url : endpoint.trim() || undefined,
          timeoutMs: seconds * 1000,
        },
      });
      if (check.ok) setEndpoint(check.url);
      toast.push({ tone: 'success', title: mode === 'local' ? 'THE SYSTEM en modo local' : 'Proxy de IA guardado' });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo guardar la configuración', message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTouched(true);
    if (!check.ok || timeoutError) return;
    setTesting(true);
    setTest(null);
    try {
      setTest(await testRemoteConnection(check.url, seconds * 1000));
    } finally {
      setTesting(false);
    }
  };

  const toggleAuto = async (autoWeeklyReport: boolean) => {
    try {
      await updateSettings({ system: { ...saved, autoWeeklyReport } });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo guardar el ajuste', message: errorMessage(e) });
    }
  };

  return (
    <Panel id="system-settings" title="THE SYSTEM" icon={Cpu} className="scroll-mt-4">
      <p className="mb-3 text-sm text-ink-300">
        Estado actual:{' '}
        <strong className={saved.mode === 'local' ? 'text-warn-300' : 'text-success-300'}>
          {saved.mode === 'local' ? 'modo local (sin IA)' : `proxy remoto${saved.endpoint ? ` · ${checkEndpoint(saved.endpoint).ok ? new URL(saved.endpoint).host : 'URL no válida'}` : ''}`}
        </strong>
      </p>

      <ChoiceGroup
        label="Modo de THE SYSTEM"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setTest(null);
        }}
        className="grid gap-2 sm:grid-cols-2"
        itemClassName="rounded-xl text-left"
        choices={MODES.map(({ value, title, description, icon: Icon }) => ({
          value,
          label: title,
          render: (selected: boolean) => (
            <span
              className={cn(
                'flex gap-3 rounded-xl border p-3 transition-colors',
                selected ? 'border-arcane-400 bg-arcane-500/18 shadow-[0_0_16px_-6px_rgb(59_134_255/0.9)]' : 'border-arcane-400/18 bg-void-900/40',
              )}
            >
              <Icon size={20} aria-hidden className={cn('mt-0.5 shrink-0', selected ? 'text-aether-300' : 'text-ink-400')} />
              <span>
                <span className="block font-semibold text-ink-50">{title}</span>
                <span className="mt-0.5 block text-sm text-ink-400">{description}</span>
              </span>
            </span>
          ),
        }))}
      />

      {mode === 'remote' ? (
        <div className="mt-4 space-y-4">
          <p className="flex gap-2.5 rounded-xl border border-danger-400/35 bg-danger-400/8 p-3 text-sm text-ink-200">
            <ShieldAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-danger-300" />
            <span>
              <strong className="text-danger-300">Nunca pegues una API key aquí.</strong> La app solo habla con tu proxy (protocolo <code className="font-hud">{PROTOCOL}</code>
              ); la clave vive en tu servidor. Las respuestas se validan con esquemas antes de convertirse en misiones. Guía: <code className="font-hud">docs/THE_SYSTEM.md</code>.
            </span>
          </p>
          <TextField
            label="URL de tu proxy"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://mi-proxy.example.com/life-rpg"
            value={endpoint}
            maxLength={300}
            onChange={(e) => {
              setEndpoint(e.target.value);
              setTest(null);
            }}
            onBlur={() => setTouched(true)}
            error={endpointError}
            help="https:// obligatorio (http:// solo en localhost). Sin usuario, contraseña ni claves en la URL."
          />
          <TextField
            label="Tiempo máximo de espera (segundos)"
            type="number"
            inputMode="numeric"
            min={2}
            max={120}
            step={1}
            value={timeoutSec}
            onChange={(e) => setTimeoutSec(e.target.value)}
            error={timeoutError}
            className="max-w-[16rem]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon={Wifi} onClick={runTest} loading={testing} disabled={saving}>
              Probar conexión
            </Button>
          </div>
          {test ? (
            <p role="status" className={cn('flex gap-2 text-sm', test.ok ? 'text-success-300' : 'text-danger-300')}>
              {test.ok ? <CircleCheck size={18} aria-hidden className="shrink-0" /> : <CircleX size={18} aria-hidden className="shrink-0" />}
              {test.message}
            </p>
          ) : null}
          <details className="rounded-xl border border-arcane-400/15 bg-void-950/40 p-3 text-sm text-ink-300">
            <summary className="cursor-pointer font-semibold text-ink-100">¿Qué datos se envían a tu proxy?</summary>
            <p className="mt-2">
              Con cada petición: tu mensaje; tu nombre de jugador, nivel, rango y XP; nivel, XP y actividad de 14 días de cada skill; los títulos de hasta 20
              objetivos y 30 misiones abiertas; y la actividad de tus 10 registros más recientes, con el aprendizaje recortado a 200 caracteres.
            </p>
            <p className="mt-2">Nunca se envían evidencias, imágenes, reflexiones completas ni la configuración de la app.</p>
          </details>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-400">
          En modo local THE SYSTEM planifica objetivos con plantillas, prepara exámenes de bancos verificados, genera informes y analiza tus diarios. No conversa
          libremente ni inventa preguntas.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={save} loading={saving} disabled={!dirty || testing}>
          Guardar configuración
        </Button>
        {!dirty ? <span className="text-sm text-ink-500">Sin cambios pendientes</span> : null}
      </div>

      <div className="mt-5 border-t border-arcane-400/12 pt-4">
        <Switch
          checked={saved.autoWeeklyReport}
          onChange={(v) => void toggleAuto(v)}
          label="Informe semanal automático"
          description="Al abrir la app en una semana nueva, THE SYSTEM resume la semana anterior con reglas locales (sin IA)."
        />
      </div>
    </Panel>
  );
}
