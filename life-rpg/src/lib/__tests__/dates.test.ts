import { describe, expect, it } from 'vitest';
import { addDays, dateRange, diffDays, isoWeekKey, startOfWeek, toLocalDateKey } from '@/lib/dates';
import { hashString, normalizeText, similarity, tokenize } from '@/lib/text';

describe('fechas locales', () => {
  it('formatea AAAA-MM-DD en hora local', () => {
    expect(toLocalDateKey(new Date(2026, 11, 17, 23, 30))).toBe('2026-12-17');
  });
  it('suma y resta días cruzando meses y años', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2027-01-02', '2026-12-30')).toBe(3);
  });
  it('calcula la semana ISO (lunes a domingo)', () => {
    expect(isoWeekKey('2026-12-17')).toBe('2026-W51');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-04')).toBe('2027-W01');
    expect(startOfWeek('2026-12-17')).toBe('2026-12-14');
    expect(startOfWeek('2026-12-14')).toBe('2026-12-14');
  });
  it('genera rangos inclusivos', () => {
    expect(dateRange('2026-12-30', '2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('texto', () => {
  it('normaliza acentos y mayúsculas', () => {
    expect(normalizeText('  Inglés   B2 ÁRBOL ')).toBe('ingles b2 arbol');
  });
  it('descarta palabras vacías', () => {
    expect(tokenize('Aprendí que el álgebra es útil para la física')).toEqual(['aprendi', 'algebra', 'util', 'fisica']);
  });
  it('mide similitud entre textos', () => {
    expect(similarity('Aprendí verbos irregulares', 'aprendí verbos irregulares')).toBe(1);
    expect(similarity('Aprendí verbos irregulares', 'Entendí las fracciones')).toBeLessThan(0.2);
  });
  it('genera huellas estables y distintas', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
  });
});
