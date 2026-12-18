import { describe, expect, it } from 'vitest';
import { buildSkillAnalytics, weeksGrid } from '@/domain/analytics';
import { buildSkillInsights, recurringTopics } from '@/domain/insights';
import { assessLogReward } from '@/domain/logRules';
import { QuestDraftSchema } from '@/domain/questDraft';
import { evidenceFingerprint, normalizeUrl } from '@/domain/evidence';
import type { DailyLog, SubSkill, XPTransaction } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';

const NOW = '2026-12-17T12:00:00.000Z';

function log(over: Partial<DailyLog>): DailyLog {
  return {
    id: Math.random().toString(36).slice(2),
    skillId: 'intelligence',
    date: '2026-12-17',
    activity: 'Estudio',
    fields: {},
    customFields: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
}

function sub(id: string, name: string): SubSkill {
  return { id, skillId: 'intelligence', name, tier: 0, origin: 'seed', createdAt: NOW, updatedAt: NOW };
}

describe('reglas de XP del diario', () => {
  const ctx = { today: '2026-12-17', rewardedForDay: false, rewardedForLog: false, recentTexts: [] };
  it('aprueba un aprendizaje nuevo de hoy o de ayer', () => {
    expect(assessLogReward({ date: '2026-12-16', learning: 'Aprendí a usar tablas dinámicas en Excel' }, ctx).eligible).toBe(true);
  });
  it('explica por qué no otorga XP', () => {
    expect(assessLogReward({ date: '2026-12-18', learning: 'x'.repeat(30) }, ctx).code).toBe('future');
    expect(assessLogReward({ date: '2026-12-10', learning: 'x'.repeat(30) }, ctx).code).toBe('too_old');
    expect(assessLogReward({ date: '2026-12-17', learning: 'corto' }, ctx).code).toBe('not_enough_learning');
    expect(assessLogReward({ date: '2026-12-17', learning: 'Aprendí algo realmente nuevo hoy' }, { ...ctx, rewardedForDay: true }).code).toBe('already_rewarded_day');
    expect(
      assessLogReward({ date: '2026-12-17', learning: 'Aprendí a usar tablas dinámicas en Excel' }, { ...ctx, recentTexts: ['aprendi a usar tablas dinamicas en excel'] }).code,
    ).toBe('repetitive');
  });
});

describe('análisis de una skill', () => {
  it('agrupa por día dentro del rango y acumula la XP', () => {
    const tx = (amount: number, createdAt: string): XPTransaction => ({
      id: createdAt,
      dedupeKey: createdAt,
      sourceType: 'daily_log',
      sourceId: 'x',
      skillId: 'intelligence',
      amount,
      reason: 'Prueba',
      createdAt,
    });
    const a = buildSkillAnalytics({
      logs: [
        log({ date: '2026-12-17', durationMin: 30, subSkillId: 's1' }),
        log({ date: '2026-12-17', durationMin: 15 }),
        log({ date: '2026-12-15', subSkillId: 's1' }),
        log({ date: '2026-11-01' }),
      ],
      transactions: [tx(40, '2026-11-02T12:00:00.000Z'), tx(10, '2026-12-15T12:00:00.000Z'), tx(10, '2026-12-17T12:00:00.000Z')],
      subSkills: [sub('s1', 'Memoria')],
      today: '2026-12-17',
      days: 7,
    });
    expect(a.days).toHaveLength(7);
    expect(a.start).toBe('2026-12-11');
    expect(a.totals).toMatchObject({ entries: 3, minutes: 45, activeDays: 2, xp: 20 });
    expect(a.cumulativeXp[0]!.xp).toBe(40);
    expect(a.cumulativeXp.at(-1)!.xp).toBe(60);
    expect(a.bySubSkill[0]).toMatchObject({ name: 'Memoria', entries: 2 });
    expect(a.hasDurations).toBe(true);
  });

  it('arma semanas completas de lunes a domingo', () => {
    const grid = weeksGrid('2026-12-01', '2026-12-17');
    expect(grid.every((w) => w.length === 7)).toBe(true);
    // 1 de diciembre de 2026 es martes: el lunes queda vacío.
    expect(grid[0]![0]).toBeNull();
    expect(grid[0]![1]).toBe('2026-12-01');
    expect(grid.flat().filter(Boolean)).toHaveLength(17);
  });
});

describe('SYSTEM INSIGHTS locales', () => {
  const skill = SKILLS.intelligence;
  const subs = [sub('s1', 'Memoria'), sub('s2', 'Investigación')];

  it('sin registros invita a empezar y sugiere misiones válidas', () => {
    const r = buildSkillInsights({ skill, logs: [], subSkills: subs, today: '2026-12-17' });
    expect(r.patterns.map((p) => p.id)).toEqual(['empty']);
    expect(r.questions.length).toBeGreaterThan(0);
    expect(r.suggestions.length).toBeGreaterThan(0);
    for (const s of r.suggestions) expect(QuestDraftSchema.safeParse(s).success).toBe(true);
  });

  it('detecta temas recurrentes, subhabilidades sin entrenar y dificultades', () => {
    const logs = [
      log({ date: '2026-12-17', activity: 'Álgebra lineal', learning: 'Matrices y determinantes', subSkillId: 's1', fields: { difficulties: 'Las matrices inversas' } }),
      log({ date: '2026-12-16', activity: 'Álgebra básica', learning: 'Repaso de matrices', subSkillId: 's1' }),
      log({ date: '2026-12-14', activity: 'Lectura', learning: 'Historia del álgebra' }),
    ];
    expect(recurringTopics(logs)).toContain('álgebra');
    const r = buildSkillInsights({ skill, logs, subSkills: subs, today: '2026-12-17' });
    expect(r.patterns.find((p) => p.id === 'focus')?.text).toContain('Memoria');
    expect(r.patterns.find((p) => p.id === 'gaps')?.text).toContain('Investigación');
    expect(r.questions[0]).toContain('matrices inversas');
    expect(r.learnings[0]!.text).toBe('Matrices y determinantes');
    for (const s of r.suggestions) expect(QuestDraftSchema.safeParse(s).success).toBe(true);
  });
});

describe('huellas de evidencia', () => {
  it('normaliza enlaces y textos para detectar duplicados', () => {
    expect(normalizeUrl('https://Example.com/path/?utm_source=a#top')).toBe('https://example.com/path');
    expect(evidenceFingerprint({ kind: 'link', url: 'https://example.com/a/' })).toBe(evidenceFingerprint({ kind: 'link', url: 'https://EXAMPLE.com/a' }));
    expect(evidenceFingerprint({ kind: 'text', text: 'Hola  Mundo' })).toBe(evidenceFingerprint({ kind: 'text', text: 'hola mundo' }));
    expect(evidenceFingerprint({ kind: 'text', text: 'a' })).not.toBe(evidenceFingerprint({ kind: 'link', url: 'a' }));
  });
});
