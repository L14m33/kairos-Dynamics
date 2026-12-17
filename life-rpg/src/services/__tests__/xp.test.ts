import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, db } from '@/db/db';
import { ensureBaseData } from '@/db/seed';
import { awardXp } from '@/services/xpService';
import { awakenPlayer } from '@/services/playerService';
import { withRewards } from '@/services/rewardFlow';

beforeEach(async () => {
  await clearAllTables();
  await ensureBaseData();
});

describe('awardXp', () => {
  it('registra origen, skill, cantidad, fecha y motivo', async () => {
    const r = await awardXp({ dedupeKey: 'quest:a', sourceType: 'quest', sourceId: 'a', questId: 'a', skillId: 'finance', amount: 42.4, reason: 'Misión de prueba' });
    expect(r.awarded).toBe(true);
    const saved = await db.xpTransactions.toArray();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ skillId: 'finance', amount: 42, questId: 'a', reason: 'Misión de prueba', sourceType: 'quest' });
    expect(Date.parse(saved[0]!.createdAt)).not.toBeNaN();
  });

  it('nunca otorga dos veces la misma recompensa, ni en paralelo', async () => {
    const input = { dedupeKey: 'quest:b', sourceType: 'quest' as const, sourceId: 'b', skillId: 'social' as const, amount: 30, reason: 'Duplicado' };
    const results = await Promise.all([awardXp(input), awardXp(input), awardXp(input)]);
    expect(results.filter((r) => r.awarded)).toHaveLength(1);
    expect(results.filter((r) => r.duplicate)).toHaveLength(2);
    expect(await db.xpTransactions.count()).toBe(1);
  });

  it('no registra cantidades nulas o negativas (nunca se quita XP)', async () => {
    const r = await awardXp({ dedupeKey: 'x', sourceType: 'quest', sourceId: 'x', skillId: 'social', amount: -10, reason: 'Nada' });
    expect(r.awarded).toBe(false);
    expect(await db.xpTransactions.count()).toBe(0);
  });
});

describe('flujo de recompensas', () => {
  it('detecta subida de nivel de skill y nivel general, y desbloquea logros', async () => {
    await awakenPlayer({ name: 'Ari', title: '', avatar: { sigil: 'eye', hue: 214 }, soundEnabled: false });
    const { events } = await withRewards(async () => {
      await awardXp({ dedupeKey: 'quest:c', sourceType: 'quest', sourceId: 'c', skillId: 'intelligence', amount: 130, reason: 'Prueba' });
      return { result: null, events: [] };
    });
    expect(events).toContainEqual({ type: 'skill_level_up', skillId: 'intelligence', from: 1, to: 2 });
    expect(events).toContainEqual({ type: 'player_level_up', from: 1, to: 2 });
    expect(events).toContainEqual({ type: 'achievement', achievementId: 'first_skill_level_up' });
    const banners = (await db.systemMessages.toArray()).map((m) => m.banner);
    expect(banners).toContain('SKILL LEVEL UP');
    expect(banners).toContain('ACHIEVEMENT UNLOCKED');
  });

  it('el despertar crea jugador, mensaje de bienvenida y el logro First Awakening', async () => {
    const events = await awakenPlayer({ name: 'Ari', title: 'El Despierto', avatar: { sigil: 'flame', hue: 262 }, soundEnabled: true });
    expect(events[0]).toEqual({ type: 'awakening', name: 'Ari' });
    expect(events).toContainEqual({ type: 'achievement', achievementId: 'first_awakening' });
    expect((await db.settings.get('settings'))?.sound.enabled).toBe(true);
    await expect(awakenPlayer({ name: 'Otro', title: '', avatar: { sigil: 'flame', hue: 1 }, soundEnabled: false })).rejects.toThrow();
  });
});
