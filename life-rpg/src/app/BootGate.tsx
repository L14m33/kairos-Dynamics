import { useEffect, useState, type ReactNode } from 'react';
import { DatabaseZap } from 'lucide-react';
import { ensureBaseData } from '@/db/seed';
import { renewRecurringQuests } from '@/services/questService';
import { checkPendingRewards } from '@/services/rewardFlow';
import { showRewards } from '@/state/rewardBus';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { errorMessage } from '@/lib/errors';

type BootState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

/**
 * Prepara la base de datos local antes de mostrar la app y pide al navegador
 * almacenamiento persistente para que no borre los datos por falta de espacio.
 */
export function BootGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BootState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    ensureBaseData()
      // Abre el ciclo nuevo de las misiones diarias y semanales; si falla, la app sigue funcionando.
      .then(() => renewRecurringQuests().catch((e: unknown) => console.warn('No se pudieron renovar las misiones recurrentes', e)))
      .then(() => {
        if (cancelled) return;
        setState({ status: 'ready' });
        void navigator.storage?.persist?.().catch(() => undefined);
        // Logros y Pruebas de Rango pendientes (p. ej. tras cambiar el ritmo de progresión): se celebran en el overlay. No retrasa el arranque.
        void checkPendingRewards()
          .then(showRewards)
          .catch((e: unknown) => console.warn('No se pudieron revisar las recompensas pendientes', e));
        // Informe semanal automático (una vez por semana, con reglas locales). Carga diferida: no retrasa el arranque.
        void import('@/services/systemService')
          .then((m) => m.maybeAutoWeeklyReport())
          .catch((e: unknown) => console.warn('No se pudo generar el informe semanal automático', e));
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') return <LoadingScreen label="System initialization" />;
  if (state.status === 'error') {
    return (
      <div className="relative z-10 grid min-h-dvh place-items-center p-6">
        <div className="holo holo-system max-w-md p-6 text-center">
          <DatabaseZap className="mx-auto text-warn-400" size={36} aria-hidden />
          <p className="system-banner mt-3 text-sm">[ STORAGE UNAVAILABLE ]</p>
          <h1 className="mt-2 text-lg font-semibold text-ink-50">No se pudo abrir el almacenamiento local</h1>
          <p className="mt-2 text-sm text-ink-300">
            LIFE RPG guarda tu progreso en este dispositivo (IndexedDB). Algunos modos de navegación privada lo bloquean. Abre la app en una ventana
            normal o revisa los permisos de almacenamiento del navegador.
          </p>
          <pre className="mt-4 max-h-28 overflow-auto rounded-lg bg-void-950/80 p-3 text-left text-xs text-danger-300">{state.message}</pre>
          <button type="button" className="btn btn-primary mt-5" onClick={() => window.location.reload()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
