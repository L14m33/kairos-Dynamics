/**
 * Datos iniciales: ajustes por defecto, estado de las 8 skills y subhabilidades
 * semilla. Es idempotente: se puede llamar varias veces sin duplicar nada.
 */
import { db } from './db';
import { SKILL_LIST } from '@/domain/skills';
import type { SkillState, SubSkill, UserSettings } from '@/domain/schemas';
import { nowIso } from '@/lib/dates';
import { normalizeText } from '@/lib/text';

export function defaultSettings(now: string = nowIso()): UserSettings {
  return {
    id: 'settings',
    particles: true,
    motion: 'system',
    textScale: 'normal',
    sound: { enabled: false, volume: 0.5 },
    progressionPace: 'standard',
    system: { mode: 'local', timeoutMs: 30000, autoWeeklyReport: true },
    createdAt: now,
    updatedAt: now,
  };
}

/** Id estable para subhabilidades semilla: permite reimportar sin duplicar. */
export function seedSubSkillId(skillId: string, name: string): string {
  return `seed:${skillId}:${normalizeText(name).replace(/[^a-z0-9]+/g, '-')}`;
}

export function buildSeedSkills(now: string): SkillState[] {
  return SKILL_LIST.map((s) => ({ id: s.id, customFields: [], createdAt: now, updatedAt: now }));
}

export function buildSeedSubSkills(now: string): SubSkill[] {
  return SKILL_LIST.flatMap((s) =>
    s.subSkills.map<SubSkill>((name) => ({
      id: seedSubSkillId(s.id, name),
      skillId: s.id,
      name,
      tier: 0,
      origin: 'seed',
      createdAt: now,
      updatedAt: now,
    })),
  );
}

/** Garantiza ajustes, skills y subhabilidades base. */
export async function ensureBaseData(): Promise<void> {
  const now = nowIso();
  await db.transaction('rw', db.settings, db.skills, db.subSkills, async () => {
    if (!(await db.settings.get('settings'))) await db.settings.add(defaultSettings(now));
    const existingSkills = new Set((await db.skills.toArray()).map((s) => s.id));
    const missingSkills = buildSeedSkills(now).filter((s) => !existingSkills.has(s.id));
    if (missingSkills.length) await db.skills.bulkAdd(missingSkills);
    const existingSubs = new Set((await db.subSkills.toArray()).map((s) => s.id));
    const missingSubs = buildSeedSubSkills(now).filter((s) => !existingSubs.has(s.id));
    if (missingSubs.length) await db.subSkills.bulkAdd(missingSubs);
  });
}
