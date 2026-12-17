import { useState, type ReactNode } from 'react';
import { Sheet } from './Sheet';
import { Button } from './Button';
import { TextField } from './Field';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  /** Texto que el jugador debe escribir exactamente para confirmar (acciones irreversibles). */
  requireText?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'primary',
  requireText,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = requireText !== undefined && typed.trim() !== requireText;

  const close = () => {
    if (busy) return;
    setTyped('');
    onClose();
  };

  const confirm = async () => {
    if (blocked) return;
    setBusy(true);
    try {
      await onConfirm();
      setTyped('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={title}
      dismissible={!busy}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" block onClick={close} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} block onClick={confirm} disabled={blocked} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-[0.95rem] leading-relaxed text-ink-200">
        {message}
        {requireText !== undefined ? (
          <TextField
            label={
              <>
                Escribe <span className="font-hud text-danger-300">{requireText}</span> para confirmar
              </>
            }
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            data-autofocus
          />
        ) : null}
      </div>
    </Sheet>
  );
}
