import { describe, expect, it } from 'vitest';
import {
  PROGRESSION,
  computeQuestXp,
  cumulativeXpForLevel,
  grantedQuestXp,
  nextTierRequirement,
  playerLevelFromXp,
  skillLevelFromXp,
  subSkillTierTotalCost,
  xpRequiredForLevel,
} from '@/domain/progression';
import { computeProgress } from '@/domain/progress';
import { rankFromTrials, evaluateRankRequirements, nextRank } from '@/domain/ranks';
import { hasDenseWindow, maxCompletionsInAWeek, achievementSkillPoints } from '@/domain/achievements';
import type { SubSkill, XPTransaction } from '@/domain/schemas';

const tx = (skillId: XPTransaction['skillId'], amount: number, subSkillId?: string): XPTransaction => ({
  id: Math.random().toString(36).slice(2),
  dedupeKey: Math.random().toString(36),
  sourceType: 'quest',
  sourceId: 'q',
  skillId,
  subSkillId,
  amount,
  reason: 'prueba',
  createdAt: new Date().toISOString(),
});

describe('curva de niveles', () => {
  it('empieza en nivel 1 y sube exactamente al alcanzar la XP requerida', () => {
    expect(skillLevelFromXp(0).level).toBe(1);
    expect(skillLevelFromXp(49).level).toBe(1);
    expect(skillLevelFromXp(50).level).toBe(2);
    expect(skillLevelFromXp(50).xpIntoLevel).toBe(0);
    const l = skillLevelFromXp(25);
    expect(l.progress).toBeCloseTo(0.5);
    expect(l.xpForNext).toBe(50);
  });

  it('cada nivel cuesta más que el anterior', () => {
    for (let lv = 1; lv < 30; lv++) {
      expect(xpRequiredForLevel(lv + 1, PROGRESSION.skillCurve)).toBeGreaterThan(xpRequiredForLevel(lv, PROGRESSION.skillCurve));
    }
  });

  it('el ritmo cambia el nivel derivado sin tocar la XP', () => {
    const xp = cumulativeXpForLevel(10, PROGRESSION.playerCurve, 'standard');
    expect(playerLevelFromXp(xp, 'standard').level).toBe(10);
    expect(playerLevelFromXp(xp, 'relaxed').level).toBeGreaterThan(10);
    expect(playerLevelFromXp(xp, 'demanding').level).toBeLessThan(10);
  });

  it('se detiene en el nivel máximo', () => {
    const info = skillLevelFromXp(10_000_000);
    expect(info.level).toBe(PROGRESSION.maxLevel);
    expect(info.isMax).toBe(true);
  });
});

describe('XP de misiones', () => {
  it('depende de dificultad, categoría y tiempo estimado', () => {
    expect(computeQuestXp({ difficulty: 'E', category: 'daily', estimatedMinutes: 20 })).toBe(10);
    expect(computeQuestXp({ difficulty: 'B', category: 'main', estimatedMinutes: 120 })).toBe(179);
    expect(computeQuestXp({ difficulty: 'S', category: 'boss', estimatedMinutes: 600 })).toBe(800);
  });
  it('el bono por tiempo tiene tope (+100 %)', () => {
    expect(computeQuestXp({ difficulty: 'C', category: 'weekly', estimatedMinutes: 10_000 })).toBe(110);
  });
  it('la XP otorgada es proporcional al puntaje', () => {
    expect(grantedQuestXp(150, 80)).toBe(120);
    expect(grantedQuestXp(150, 100)).toBe(150);
    expect(grantedQuestXp(150, 130)).toBe(150);
  });
});

describe('subhabilidades y Skill Points', () => {
  it('calcula costos acumulados y requisitos por tier', () => {
    expect(subSkillTierTotalCost(0)).toBe(0);
    expect(subSkillTierTotalCost(2)).toBe(3);
    expect(nextTierRequirement(0)).toEqual({ xp: 40, cost: 1 });
    expect(nextTierRequirement(4)).toBeUndefined();
  });

  it('deriva niveles, XP por subhabilidad y Skill Points del registro de XP', () => {
    const now = new Date().toISOString();
    const sub: SubSkill = { id: 's1', skillId: 'intelligence', name: 'Idiomas', tier: 1, origin: 'system', createdAt: now, updatedAt: now };
    const p = computeProgress({
      transactions: [tx('intelligence', 60, 's1'), tx('culture', 50)],
      subSkills: [sub],
      achievements: [],
      achievementSkillPoints: 1,
      completedTrials: [],
      pace: 'standard',
    });
    expect(p.totalXp).toBe(110);
    expect(p.skills.intelligence.level.level).toBe(2);
    expect(p.skills.culture.level.level).toBe(2);
    expect(p.skills.physical.level.level).toBe(1);
    expect(p.skills.intelligence.subSkills[0]?.xp).toBe(60);
    // 2 skills en nivel 2 (+2) + logro (+1) − tier 1 (1) = 2 disponibles
    expect(p.skillPoints).toEqual({ earned: 3, spent: 1, available: 2 });
    expect(p.rank).toBe('E');
  });
});

describe('rangos', () => {
  it('solo cuenta pruebas superadas en orden', () => {
    expect(rankFromTrials([])).toBe('E');
    expect(rankFromTrials(['D'])).toBe('D');
    expect(rankFromTrials(['D', 'C'])).toBe('C');
    expect(rankFromTrials(['C'])).toBe('E');
    expect(nextRank('S')).toBeUndefined();
  });
  it('evalúa hitos de progreso, no solo XP', () => {
    const checks = evaluateRankRequirements('D', { playerLevel: 9, skillLevels: [2, 2, 1], completedQuests: 5, bossOrExamPassed: 0, activeDays: 10 });
    const skills = checks.find((c) => c.id === 'skills');
    expect(skills?.met).toBe(false);
    expect(checks.find((c) => c.id === 'playerLevel')?.met).toBe(true);
  });
});

describe('condiciones de logros', () => {
  it('detecta 7 días activos dentro de 14 días', () => {
    const dense = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-06', '2026-12-08', '2026-12-10', '2026-12-14'];
    expect(hasDenseWindow(dense, 7, 14)).toBe(true);
    const sparse = ['2026-11-01', '2026-11-05', '2026-11-10', '2026-11-15', '2026-11-20', '2026-11-25', '2026-11-30'];
    expect(hasDenseWindow(sparse, 7, 14)).toBe(false);
  });
  it('cuenta misiones completadas por semana ISO', () => {
    const iso = (d: string) => new Date(`${d}T12:00:00`).toISOString();
    expect(maxCompletionsInAWeek([iso('2026-12-14'), iso('2026-12-16'), iso('2026-12-20'), iso('2026-12-21')])).toBe(3);
  });
  it('suma los Skill Points de logros desbloqueados', () => {
    expect(achievementSkillPoints(['first_awakening', 'first_quest', 'balanced_soul'])).toBe(3);
  });
});
