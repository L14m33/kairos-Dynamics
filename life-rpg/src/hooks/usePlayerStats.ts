import { useLiveQuery } from 'dexie-react-hooks';
import { computePlayerStats, type PlayerStats } from '@/services/statsService';

export type { PlayerStats };

/** Contadores del jugador derivados de evaluaciones y registros (en vivo). */
export function usePlayerStats(): PlayerStats | undefined {
  return useLiveQuery(computePlayerStats, []);
}
