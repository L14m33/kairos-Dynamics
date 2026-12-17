import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

interface State {
  error: Error | null;
}

/** Captura errores de renderizado para que la app muestre un mensaje útil en lugar de una pantalla en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[LIFE RPG] Error de interfaz', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="relative z-10 grid min-h-dvh place-items-center p-6">
        <div className="holo holo-system max-w-md p-6 text-center">
          <TriangleAlert className="mx-auto text-warn-400" size={36} aria-hidden />
          <p className="system-banner mt-3 text-sm">[ SYSTEM ERROR ]</p>
          <h1 className="mt-2 text-lg font-semibold text-ink-50">Algo salió mal al mostrar esta pantalla</h1>
          <p className="mt-2 text-sm text-ink-300">Tus datos siguen guardados en este dispositivo. Recarga la aplicación para continuar.</p>
          <pre className="mt-4 max-h-32 overflow-auto rounded-lg bg-void-950/80 p-3 text-left text-xs text-danger-300">{this.state.error.message}</pre>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" className="btn btn-secondary" onClick={() => this.setState({ error: null })}>
              Reintentar
            </button>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Recargar
            </button>
          </div>
        </div>
      </div>
    );
  }
}
