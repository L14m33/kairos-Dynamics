import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
  /** Si es false, no se cierra con Escape ni tocando el fondo (p. ej. mientras guarda). */
  dismissible?: boolean;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openSheets = 0;

/** Hoja inferior en móvil y diálogo centrado en pantallas grandes. Accesible: foco atrapado, Escape, aria-modal. */
export function Sheet(props: SheetProps) {
  return createPortal(<AnimatePresence>{props.open ? <SheetInner {...props} /> : null}</AnimatePresence>, document.body);
}

function SheetInner({ onClose, title, description, children, footer, size = 'md', dismissible = true }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    openSheets += 1;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel;
    first?.focus({ preventScroll: true });

    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!panel) return;
      if (e.key === 'Escape' && dismissibleRef.current) {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        return;
      }
      const firstNode = nodes[0]!;
      const lastNode = nodes[nodes.length - 1]!;
      if (e.shiftKey && (document.activeElement === firstNode || document.activeElement === panel)) {
        e.preventDefault();
        lastNode.focus();
      } else if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        firstNode.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openSheets -= 1;
      if (openSheets <= 0) {
        openSheets = 0;
        document.body.style.overflow = '';
      }
      // Si otra hoja ya tomó el foco (p. ej. «Ver» → «Editar»), no se lo quitamos.
      const active = document.activeElement;
      const focusIsFree = !active || active === document.body || (panel?.contains(active) ?? false);
      if (focusIsFree && previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <motion.div
        className="absolute inset-0 bg-void-950/75 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={() => dismissible && onClose()}
        aria-hidden
      />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'holo holo-system relative flex max-h-[92dvh] w-full flex-col rounded-b-none outline-none sm:rounded-b-2xl',
          size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink-500/40 sm:hidden" aria-hidden />
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-3">
          <div className="min-w-0">
            <h2 id={titleId} className="font-hud text-lg font-semibold uppercase tracking-[0.12em] text-ink-50">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-ink-300">
                {description}
              </p>
            ) : null}
          </div>
          {dismissible ? (
            <button type="button" onClick={onClose} className="btn btn-ghost btn-icon -mr-2 -mt-1" aria-label="Cerrar">
              <X size={20} aria-hidden />
            </button>
          ) : null}
        </header>
        <div className="divider-glow" />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer ? (
          <footer className="border-t border-arcane-400/15 px-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 sm:pb-4">{footer}</footer>
        ) : (
          <div className="pb-[env(safe-area-inset-bottom)]" />
        )}
      </motion.div>
    </div>
  );
}
