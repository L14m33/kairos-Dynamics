import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

export default function NotFoundPage() {
  return (
    <div className="page">
      <p className="system-banner mb-4 text-xs">[ ZONA DESCONOCIDA ]</p>
      <EmptyState
        icon={Compass}
        title="Esta ruta no existe"
        action={
          <ButtonLink to="/" variant="primary">
            Volver a HOME
          </ButtonLink>
        }
      >
        THE SYSTEM no encontró nada aquí. Puede que el elemento se haya eliminado.
      </EmptyState>
    </div>
  );
}
