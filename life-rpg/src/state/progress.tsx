import { createContext, useContext, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ProgressSnapshot } from '@/domain/progress';
import { loadProgressSnapshot } from '@/services/progressService';

const ProgressContext = createContext<ProgressSnapshot | undefined>(undefined);

/** Calcula una sola vez (en vivo) el progreso derivado del registro de XP y lo comparte con toda la app. */
export function ProgressProvider({ children }: { children: ReactNode }) {
  const snapshot = useLiveQuery(loadProgressSnapshot, []);
  return <ProgressContext.Provider value={snapshot}>{children}</ProgressContext.Provider>;
}

/** undefined mientras carga. */
export function useProgress(): ProgressSnapshot | undefined {
  return useContext(ProgressContext);
}
