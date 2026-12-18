import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { FileJson, ShieldCheck, TriangleAlert, Upload } from 'lucide-react';
import { parseBackup, restoreBackup, type BackupSummary, type ParseBackupResult } from '@/services/backupService';
import { renewRecurringQuests } from '@/services/questService';
import { checkPendingRewards } from '@/services/rewardFlow';
import { showRewards } from '@/state/rewardBus';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { formatLongDate, formatTime } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';

type State =
  | { status: 'idle' }
  | { status: 'reading'; fileName: string }
  | { status: 'error'; fileName: string; message: string }
  | { status: 'ready'; fileName: string; result: Extract<ParseBackupResult, { ok: true }> };

interface ImportBackupSheetProps {
  open: boolean;
  onClose: () => void;
  /** Hay datos en este dispositivo que la copia reemplazará. */
  replacing: boolean;
}

/** Tras restaurar: renueva misiones recurrentes, revisa recompensas pendientes y vuelve a HOME. */
function useFinishRestore() {
  const navigate = useNavigate();
  const toast = useToast();
  return useCallback(
    async (summary: BackupSummary) => {
      await renewRecurringQuests().catch(() => 0);
      const events = await checkPendingRewards().catch(() => []);
      navigate('/', { replace: true });
      toast.push({
        tone: 'success',
        title: 'Copia restaurada',
        message: `Bienvenido de nuevo, ${summary.playerName}.${summary.remoteDisabled ? ' THE SYSTEM quedó en modo local: si usabas un proxy, reactívalo en PROFILE.' : ''}`,
        durationMs: 6000,
      });
      showRewards(events);
    },
    [navigate, toast],
  );
}

/** Importar una copia JSON: valida el archivo, muestra qué contiene y pide confirmación antes de reemplazar nada. */
export function ImportBackupSheet({ open, onClose, replacing }: ImportBackupSheetProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ status: 'idle' });
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const finish = useFinishRestore();

  const close = () => {
    if (busy) return;
    setState({ status: 'idle' });
    setUnderstood(false);
    onClose();
  };

  const pick = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setUnderstood(false);
    setState({ status: 'reading', fileName: file.name });
    try {
      const result = parseBackup(await file.text());
      setState(result.ok ? { status: 'ready', fileName: file.name, result } : { status: 'error', fileName: file.name, message: result.error });
    } catch (e) {
      setState({ status: 'error', fileName: file.name, message: `No se pudo leer el archivo: ${errorMessage(e)}` });
    }
  };

  const restore = async () => {
    if (state.status !== 'ready' || (replacing && !understood)) return;
    setBusy(true);
    try {
      await restoreBackup(state.result.backup);
      setBusy(false);
      setState({ status: 'idle' });
      setUnderstood(false);
      onClose();
      await finish(state.result.summary);
    } catch (e) {
      setBusy(false);
      setState({ status: 'error', fileName: state.fileName, message: `No se pudo importar: ${errorMessage(e)}. Tus datos no se modificaron.` });
    }
  };

  const ready = state.status === 'ready';

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Importar copia de seguridad"
      description="Archivo JSON exportado desde LIFE RPG."
      dismissible={!busy}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" block onClick={close} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant={replacing ? 'danger' : 'primary'}
            block
            icon={Upload}
            loading={busy}
            disabled={!ready || (replacing && !understood)}
            onClick={() => void restore()}
          >
            {replacing ? 'Reemplazar' : 'Restaurar'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Elegir archivo de copia"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <Button variant="secondary" block icon={FileJson} onClick={() => fileRef.current?.click()} loading={state.status === 'reading'}>
          {state.status === 'idle' ? 'Elegir archivo' : 'Elegir otro archivo'}
        </Button>

        {state.status === 'error' ? (
          <div role="alert" className="flex gap-3 rounded-xl border border-danger-400/40 bg-danger-400/10 p-3 text-sm">
            <TriangleAlert size={20} className="mt-0.5 shrink-0 text-danger-300" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold text-danger-300">Copia rechazada · {state.fileName}</p>
              <p className="mt-1 text-ink-200">{state.message}</p>
              <p className="mt-1 text-ink-400">No se ha modificado nada.</p>
            </div>
          </div>
        ) : null}

        {ready ? <Summary fileName={state.fileName} summary={state.result.summary} /> : null}

        {ready && replacing ? (
          <div className="rounded-xl border border-warn-400/40 bg-warn-400/10 p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold text-warn-300">
              <TriangleAlert size={18} aria-hidden /> Se reemplazarán TODOS tus datos actuales
            </p>
            <p className="mt-1 text-ink-200">
              Tu jugador, misiones, diarios, evidencias, XP y logros de este dispositivo se sustituirán por los de la copia. No se puede deshacer:
              si quieres conservarlos, exporta antes una copia.
            </p>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-ink-100">
              <input type="checkbox" className="size-5 accent-danger-400" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              Entiendo que mis datos actuales se reemplazarán
            </label>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function Summary({ fileName, summary }: { fileName: string; summary: BackupSummary }) {
  const rows: Array<[string, number]> = [
    ['Misiones', summary.counts.quests],
    ['Registros del diario', summary.counts.dailyLogs],
    ['Evidencias', summary.counts.evidence],
    ['Logros', summary.counts.achievements],
    ['Objetivos', summary.counts.goals],
    ['Mensajes de THE SYSTEM', summary.counts.systemMessages],
  ];
  return (
    <section aria-label="Contenido de la copia" className="rounded-xl border border-success-400/30 bg-success-400/5 p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-success-300">
        <ShieldCheck size={18} aria-hidden /> Copia válida · {fileName}
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-ink-200">
        <dt className="text-ink-400">Jugador</dt>
        <dd className="font-semibold text-ink-50">{summary.playerName}</dd>
        <dt className="text-ink-400">Exportada</dt>
        <dd>
          {formatLongDate(summary.exportedAt)} · {formatTime(summary.exportedAt)}
        </dd>
        <dt className="text-ink-400">XP total</dt>
        <dd>{formatNumber(summary.totalXp)}</dd>
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-400">{label}</dt>
            <dd>{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
      {summary.remoteDisabled ? (
        <p className="mt-2 text-ink-300">La copia tenía THE SYSTEM conectado a un proxy: se importará en modo local. Podrás reactivarlo en PROFILE.</p>
      ) : null}
    </section>
  );
}
