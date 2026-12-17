import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { defaultSettings } from '@/db/seed';
import type { Player, UserSettings } from '@/domain/schemas';

const EPOCH = '1970-01-01T00:00:00.000Z';
const FALLBACK_SETTINGS = defaultSettings(EPOCH);

/** Ajustes del jugador (en vivo). Mientras cargan, devuelve los valores por defecto. */
export function useSettings(): UserSettings {
  return useLiveQuery(async () => (await db.settings.get('settings')) ?? FALLBACK_SETTINGS, [], FALLBACK_SETTINGS);
}

/** undefined = cargando · null = no existe jugador todavía. */
export function usePlayer(): Player | null | undefined {
  return useLiveQuery(async () => (await db.players.get('player')) ?? null, []);
}

/** Preferencia de movimiento reducido del sistema operativo. */
export function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** ¿Debe reducirse el movimiento según el ajuste del jugador y el sistema? */
export function useReduceMotion(): boolean {
  const settings = useSettings();
  const systemReduced = usePrefersReducedMotion();
  if (settings.motion === 'reduce') return true;
  if (settings.motion === 'full') return false;
  return systemReduced;
}
