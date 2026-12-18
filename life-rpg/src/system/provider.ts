/**
 * Elección del proveedor de THE SYSTEM según los ajustes del jugador.
 * Sin proxy configurado (o si falla), siempre queda el modo local.
 */
import { db } from '@/db/db';
import { addDays, toLocalDateKey } from '@/lib/dates';
import type { AIProvider } from './contract';
import { LocalProvider } from './localProvider';
import { RemoteProvider } from './remoteProvider';

export function createLocalProvider(): LocalProvider {
  return new LocalProvider({
    logs: () => db.dailyLogs.where('date').aboveOrEqual(addDays(toLocalDateKey(), -60)).toArray(),
    subSkills: () => db.subSkills.toArray(),
  });
}

export interface ResolvedProviders {
  /** El proveedor que se intenta primero. */
  primary: AIProvider;
  local: LocalProvider;
  /** El modo remoto está elegido pero mal configurado (se usa el local). */
  configError?: string;
}

export async function resolveProviders(): Promise<ResolvedProviders> {
  const settings = await db.settings.get('settings');
  const local = createLocalProvider();
  if (settings?.system.mode !== 'remote') return { primary: local, local };
  try {
    return { primary: new RemoteProvider(settings.system.endpoint ?? '', settings.system.timeoutMs), local };
  } catch (e) {
    return { primary: local, local, configError: e instanceof Error ? e.message : 'configuración inválida' };
  }
}
