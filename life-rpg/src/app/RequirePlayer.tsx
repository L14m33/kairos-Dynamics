import { Navigate, Outlet } from 'react-router';
import { usePlayer } from '@/hooks/useData';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

/** Sin jugador, toda ruta lleva al despertar. */
export function RequirePlayer() {
  const player = usePlayer();
  if (player === undefined) return <LoadingScreen />;
  if (player === null) return <Navigate to="/awaken" replace />;
  return <Outlet />;
}
