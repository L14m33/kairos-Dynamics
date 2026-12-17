import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';

interface PageHeaderProps {
  /** Etiqueta HUD superior, p. ej. «CHARACTER STATUS». */
  kicker?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Ruta de regreso, o true para volver en el historial. */
  back?: string | true;
  actions?: ReactNode;
}

export function PageHeader({ kicker, title, subtitle, back, actions }: PageHeaderProps) {
  const navigate = useNavigate();
  const goBack = () => {
    if (back === true) {
      if (window.history.length > 1) navigate(-1);
      else navigate('/');
    } else if (typeof back === 'string') {
      navigate(back);
    }
  };
  return (
    <header className="mb-5 flex items-start gap-3">
      {back ? (
        <button type="button" onClick={goBack} className="btn btn-secondary btn-icon mt-0.5 shrink-0" aria-label="Volver">
          <ArrowLeft size={20} aria-hidden />
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        {kicker ? <p className="system-banner text-xs">{kicker}</p> : null}
        <h1 className="mt-0.5 font-hud text-2xl font-semibold uppercase tracking-[0.08em] text-ink-50 text-glow">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-300">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
