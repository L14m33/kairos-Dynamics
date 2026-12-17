import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData, seedSubSkillId } from '@/db/seed';
import { addSubSkill, deleteSubSkill, findOrCreateSubSkill, updateSubSkill, upgradeSubSkill } from '@/services/subSkillService';
import { awardXp } from '@/services/xpService';
import { loadProgressSnapshot } from '@/services/progressService';
import { truncate } from '@/lib/text';

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
});

describe('subhabilidades', () => {
  it('crea subhabilidades propias y rechaza nombres repetidos sin importar mayúsculas ni acentos', async () => {
    const sub = await addSubSkill({ skillId: 'intelligence', name: 'Idiomas' });
    expect(sub).toMatchObject({ skillId: 'intelligence', tier: 0, origin: 'user' });
    await expect(addSubSkill({ skillId: 'intelligence', name: 'idiomas' })).rejects.toThrow(/Ya existe/);
    // «Memoria» ya existe como subhabilidad base: el acento y las mayúsculas no engañan al control.
    await expect(addSubSkill({ skillId: 'intelligence', name: 'MEMÓRIA' })).rejects.toThrow(/Ya existe la subhabilidad «Memoria»/);
    // El mismo nombre sí puede existir en otra skill.
    await expect(addSubSkill({ skillId: 'culture', name: 'Idiomas' })).resolves.toBeTruthy();
  });

  it('findOrCreate reutiliza la existente', async () => {
    const a = await findOrCreateSubSkill({ skillId: 'culture', name: 'Idiomas' });
    const b = await findOrCreateSubSkill({ skillId: 'culture', name: 'IDIOMAS' });
    expect(b.id).toBe(a.id);
    expect(a.origin).toBe('system');
  });

  it('no permite renombrar ni eliminar subhabilidades base', async () => {
    const seedId = seedSubSkillId('intelligence', 'Memoria');
    await expect(updateSubSkill(seedId, { name: 'Otra' })).rejects.toThrow(/base/);
    await expect(deleteSubSkill(seedId)).rejects.toThrow(/base/);
  });

  it('solo elimina subhabilidades sin progreso', async () => {
    const clean = await addSubSkill({ skillId: 'finance', name: 'Inversión' });
    await deleteSubSkill(clean.id);
    expect(await db.subSkills.get(clean.id)).toBeUndefined();

    const used = await addSubSkill({ skillId: 'finance', name: 'Trading' });
    await awardXp({ dedupeKey: 'q:1', sourceType: 'quest', sourceId: '1', skillId: 'finance', subSkillId: used.id, amount: 5, reason: 'Prueba' });
    await expect(deleteSubSkill(used.id)).rejects.toThrow(/No se puede eliminar/);
  });

  it('subir de tier exige XP en la subhabilidad y Skill Points, y los descuenta', async () => {
    const sub = await addSubSkill({ skillId: 'technology', name: 'Python' });
    await expect(upgradeSubSkill(sub.id)).rejects.toThrow(/Necesitas 40 XP/);

    // 40 XP en la subhabilidad: suficiente XP, pero aún sin Skill Points (la skill sigue en nivel 1).
    await awardXp({ dedupeKey: 'q:a', sourceType: 'quest', sourceId: 'a', skillId: 'technology', subSkillId: sub.id, amount: 40, reason: 'Práctica' });
    await expect(upgradeSubSkill(sub.id)).rejects.toThrow(/Skill Point/);

    // Más XP en la skill: sube de nivel y gana Skill Points.
    await awardXp({ dedupeKey: 'q:b', sourceType: 'quest', sourceId: 'b', skillId: 'technology', amount: 60, reason: 'Proyecto' });
    const before = await loadProgressSnapshot();
    expect(before.skillPoints.available).toBeGreaterThanOrEqual(1);

    const events = await upgradeSubSkill(sub.id);
    expect(events).toContainEqual({ type: 'subskill_tier_up', skillId: 'technology', subSkillName: 'Python', tier: 1 });
    expect((await db.subSkills.get(sub.id))?.tier).toBe(1);
    const after = await loadProgressSnapshot();
    expect(after.skillPoints.spent).toBe(before.skillPoints.spent + 1);
    expect(after.skillPoints.available).toBe(before.skillPoints.available - 1);
    // La XP nunca se toca al invertir puntos.
    expect(after.totalXp).toBe(before.totalXp);
  });

  it('dos subidas simultáneas no gastan los puntos dos veces', async () => {
    const sub = await addSubSkill({ skillId: 'technology', name: 'SQL' });
    await awardXp({ dedupeKey: 'q:c', sourceType: 'quest', sourceId: 'c', skillId: 'technology', subSkillId: sub.id, amount: 100, reason: 'Práctica' });
    const results = await Promise.allSettled([upgradeSubSkill(sub.id), upgradeSubSkill(sub.id)]);
    const tier = (await db.subSkills.get(sub.id))?.tier ?? 0;
    const snapshot = await loadProgressSnapshot();
    // Con 100 XP la subhabilidad no alcanza el tier 2 (120 XP): como máximo una subida.
    expect(tier).toBe(1);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(snapshot.skillPoints.available).toBeGreaterThanOrEqual(0);
  });
});

describe('truncate', () => {
  it('no parte palabras', () => {
    expect(truncate('THE SYSTEM opera en modo local y espera tus objetivos', 22)).toBe('THE SYSTEM opera en…');
    expect(truncate('corto', 22)).toBe('corto');
  });
});
