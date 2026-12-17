import { useState } from 'react';

/**
 * Número que aumenta cada vez que `open` pasa a true. Úsalo como `key` para
 * montar un formulario limpio en cada apertura sin borrar lo que el jugador
 * ya escribió (un reset en useEffect llega tarde y puede pisar la entrada).
 */
export function useOpenSession(open: boolean): number {
  const [prev, setPrev] = useState(open);
  const [session, setSession] = useState(0);
  if (open !== prev) {
    setPrev(open);
    if (open) setSession((s) => s + 1);
  }
  return session;
}
