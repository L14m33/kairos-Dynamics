import { Hexagon } from 'lucide-react';

/** Estado de carga a pantalla completa, con estética de THE SYSTEM. */
export function LoadingScreen({ label = 'Sincronizando con THE SYSTEM' }: { label?: string }) {
  return (
    <div className="relative z-10 grid min-h-dvh place-items-center px-6" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4 text-center">
        <Hexagon size={44} className="animate-spin-slow text-aether-400 drop-shadow-[0_0_12px_rgb(63_216_255/0.7)]" aria-hidden />
        <p className="system-banner text-sm">[ {label} ]</p>
      </div>
    </div>
  );
}

/** Indicador de carga dentro de una sección. */
export function InlineLoading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-ink-400" role="status" aria-live="polite">
      <Hexagon size={20} className="animate-spin-slow text-arcane-400" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}
