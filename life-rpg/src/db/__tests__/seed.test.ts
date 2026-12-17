import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { SKILL_LIST } from '@/domain/skills';

describe('semilla de la base de datos', () => {
  beforeEach(async () => {
    await clearAllTables();
  });

  it('crea ajustes, 8 skills y sus subhabilidades sin duplicar al repetir', async () => {
    await ensureBaseData();
    await ensureBaseData();
    const expectedSubs = SKILL_LIST.reduce((n, s) => n + s.subSkills.length, 0);
    expect(await db.settings.count()).toBe(1);
    expect(await db.skills.count()).toBe(8);
    expect(await db.subSkills.count()).toBe(expectedSubs);
    const settings = await db.settings.get('settings');
    expect(settings?.system.mode).toBe('local');
  });

  it('el índice único dedupeKey impide insertar dos veces la misma recompensa', async () => {
    const tx = {
      dedupeKey: 'quest:q1',
      sourceType: 'quest' as const,
      sourceId: 'q1',
      skillId: 'intelligence' as const,
      amount: 50,
      reason: 'Prueba',
      createdAt: new Date().toISOString(),
    };
    await db.xpTransactions.add({ id: 'a', ...tx });
    await expect(db.xpTransactions.add({ id: 'b', ...tx })).rejects.toThrow();
    expect(await db.xpTransactions.count()).toBe(1);
  });
});
