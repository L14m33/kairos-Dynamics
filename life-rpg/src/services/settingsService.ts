import { db } from '@/db/db';
import { defaultSettings } from '@/db/seed';
import { UserSettingsSchema, type UserSettings } from '@/domain/schemas';
import { nowIso } from '@/lib/dates';

export type SettingsPatch = Partial<Omit<UserSettings, 'id' | 'createdAt' | 'updatedAt'>>;

/** Actualiza los ajustes validando el resultado completo con su esquema. */
export async function updateSettings(patch: SettingsPatch): Promise<UserSettings> {
  return db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('settings')) ?? defaultSettings();
    const next = UserSettingsSchema.parse({ ...current, ...patch, updatedAt: nowIso() });
    await db.settings.put(next);
    return next;
  });
}

/** Marca como leídos los mensajes de THE SYSTEM. */
export async function markSystemSeen(): Promise<void> {
  await updateSettings({ systemSeenAt: nowIso() });
}
