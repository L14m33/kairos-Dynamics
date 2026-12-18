import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Registra el service worker (funcionamiento sin conexión) y avisa cuando hay una
 * versión nueva: el jugador decide cuándo actualizar, nunca se recarga sola.
 */
export function PwaUpdatePrompt() {
  const toast = useToast();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Mientras la app está abierta, busca actualizaciones cada hora.
      if (registration) window.setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS);
    },
    onRegisterError(error) {
      console.warn('No se pudo registrar el service worker', error);
    },
  });

  useEffect(() => {
    if (!offlineReady) return;
    toast.push({ tone: 'success', title: 'Lista sin conexión', message: 'LIFE RPG ya funciona sin internet en este dispositivo.' });
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady, toast]);

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="holo holo-system fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[59] mx-auto max-w-md p-4"
    >
      <p className="system-banner text-xs">[ UPDATE AVAILABLE ]</p>
      <p className="mt-1 text-[0.9375rem] text-ink-100">Hay una nueva versión de LIFE RPG. Tu progreso se conserva al actualizar.</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="primary" icon={RefreshCw} onClick={() => void updateServiceWorker(true)}>
          Actualizar ahora
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
          Más tarde
        </Button>
      </div>
    </div>
  );
}
