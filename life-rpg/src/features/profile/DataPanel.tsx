import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Download, HardDrive, RotateCcw, Upload } from 'lucide-react';
import { backupFileName, createBackup, resetAllData, serializeBackup } from '@/services/backupService';
import { ImportBackupSheet } from '@/features/backup/ImportBackupSheet';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';
import { downloadText } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

/** Exportar e importar el progreso (JSON validado) y reiniciar con confirmación escrita. */
export function DataPanel() {
  const toast = useToast();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resetting, setResetting] = useState(false);

  const exportNow = async () => {
    setExporting(true);
    try {
      const backup = await createBackup();
      const fileName = backupFileName();
      downloadText(serializeBackup(backup), fileName);
      toast.push({ tone: 'success', title: 'Copia exportada', message: `${fileName} · guárdala en un lugar privado: incluye tus diarios.` });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo exportar la copia', message: errorMessage(e) });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Panel id="data" title="Datos y copia de seguridad" icon={HardDrive}>
      <p className="text-sm leading-relaxed text-ink-300">
        Tu progreso se guarda solo en este dispositivo. Exporta una copia para conservarla o para continuar en otro dispositivo; al
        importarla se valida cada registro antes de escribir nada.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button icon={Download} block loading={exporting} onClick={() => void exportNow()}>
          Exportar copia (JSON)
        </Button>
        <Button variant="secondary" icon={Upload} block onClick={() => setImporting(true)}>
          Importar copia
        </Button>
      </div>

      <div className="mt-5 rounded-xl border border-danger-400/30 bg-danger-400/5 p-3">
        <h3 className="hud-label text-danger-300">Zona de peligro</h3>
        <p className="mt-1 text-sm text-ink-300">Reiniciar borra tu jugador, misiones, diarios, evidencias, XP y logros de este dispositivo.</p>
        <Button variant="danger" icon={RotateCcw} className="mt-3" onClick={() => setResetting(true)}>
          Reiniciar progreso
        </Button>
      </div>

      <ImportBackupSheet open={importing} onClose={() => setImporting(false)} replacing />
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        tone="danger"
        title="Reiniciar todo el progreso"
        confirmLabel="Borrar todo"
        requireText="REINICIAR"
        message={
          <>
            <p>
              Se borrarán para siempre tu jugador, misiones, diarios, evidencias, XP, logros y mensajes de THE SYSTEM de este dispositivo.
              Esta acción no se puede deshacer.
            </p>
            <p>
              ¿Quieres conservarlos?{' '}
              <button type="button" className="font-semibold text-arcane-300 underline underline-offset-2" onClick={() => void exportNow()}>
                Exporta antes una copia
              </button>
              .
            </p>
          </>
        }
        onConfirm={async () => {
          try {
            await resetAllData();
          } catch (e) {
            toast.push({ tone: 'error', title: 'No se pudo reiniciar', message: errorMessage(e) });
            return;
          }
          navigate('/awaken', { replace: true });
          toast.push({ tone: 'system', title: '[ SYSTEM RESET ]', message: 'Progreso borrado. Un nuevo despertar te espera.' });
        }}
      />
    </Panel>
  );
}
