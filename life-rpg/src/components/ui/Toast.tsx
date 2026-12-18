import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert, CircleCheck, Info, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'info' | 'success' | 'error' | 'system';

interface ToastItem {
  id: number;
  title: string;
  message?: string;
  tone: ToastTone;
}

interface ToastApi {
  push: (toast: { title: string; message?: string; tone?: ToastTone; durationMs?: number }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const icons = { info: Info, success: CircleCheck, error: CircleAlert, system: Sparkles } as const;
const tones = {
  info: 'text-arcane-300',
  success: 'text-success-400',
  error: 'text-danger-300',
  system: 'text-aether-300',
} as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback<ToastApi['push']>(
    ({ title, message, tone = 'info', durationMs = 3600 }) => {
      const id = ++counter.current;
      setItems((list) => [...list.slice(-2), { id, title, message, tone }]);
      window.setTimeout(() => dismiss(id), durationMs);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto flex w-full max-w-lg flex-col gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]"
        aria-live="polite"
        aria-atomic="false"
      >
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const Icon = icons[t.tone];
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: -16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="holo holo-system pointer-events-auto flex items-start gap-3 px-4 py-3"
                role={t.tone === 'error' ? 'alert' : 'status'}
              >
                <Icon size={20} className={cn('mt-0.5 shrink-0', tones[t.tone])} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className={cn('font-semibold', t.tone === 'system' ? 'system-banner text-sm' : 'text-ink-50')}>{t.title}</p>
                  {t.message ? <p className="mt-0.5 text-sm text-ink-300">{t.message}</p> : null}
                </div>
                <button type="button" onClick={() => dismiss(t.id)} className="-mr-1 -mt-1 rounded-lg p-1.5 text-ink-400 hover:text-ink-100" aria-label="Cerrar aviso">
                  <X size={16} aria-hidden />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de ToastProvider');
  return ctx;
}
