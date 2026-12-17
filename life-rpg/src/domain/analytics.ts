/** Análisis de una skill: actividad, constancia y evolución en un rango de días. */
import { addDays, dateRange, isoToLocalDateKey } from '@/lib/dates';
import type { DailyLog, SubSkill, XPTransaction } from './schemas';

export interface DayBucket {
  date: string;
  entries: number;
  minutes: number;
  xp: number;
}

export interface SkillAnalytics {
  start: string;
  end: string;
  days: DayBucket[];
  totals: {
    entries: number;
    minutes: number;
    activeDays: number;
    xp: number;
    /** Minutos promedio por día con actividad (solo registros con duración). */
    avgMinutesPerActiveDay: number;
  };
  /** XP acumulada de la skill al final de cada día del rango. */
  cumulativeXp: Array<{ date: string; xp: number }>;
  /** Registros por subhabilidad dentro del rango, de mayor a menor. */
  bySubSkill: Array<{ id: string; name: string; entries: number; minutes: number }>;
  /** ¿Hay alguna duración registrada en el rango? */
  hasDurations: boolean;
}

export interface AnalyticsInput {
  logs: DailyLog[];
  /** Transacciones de XP de esta skill (diario y misiones). */
  transactions: XPTransaction[];
  subSkills: SubSkill[];
  today: string;
  days: number;
}

export function buildSkillAnalytics({ logs, transactions, subSkills, today, days }: AnalyticsInput): SkillAnalytics {
  const start = addDays(today, -(Math.max(1, days) - 1));
  const buckets = new Map<string, DayBucket>(dateRange(start, today).map((d) => [d, { date: d, entries: 0, minutes: 0, xp: 0 }]));
  const inRange = logs.filter((l) => l.date >= start && l.date <= today);

  const subNames = new Map(subSkills.map((s) => [s.id, s.name]));
  const bySub = new Map<string, { id: string; name: string; entries: number; minutes: number }>();
  let hasDurations = false;

  for (const log of inRange) {
    const b = buckets.get(log.date);
    if (!b) continue;
    b.entries += 1;
    if (log.durationMin) {
      b.minutes += log.durationMin;
      hasDurations = true;
    }
    const key = log.subSkillId && subNames.has(log.subSkillId) ? log.subSkillId : 'none';
    const entry = bySub.get(key) ?? { id: key, name: key === 'none' ? 'Sin subhabilidad' : subNames.get(key)!, entries: 0, minutes: 0 };
    entry.entries += 1;
    entry.minutes += log.durationMin ?? 0;
    bySub.set(key, entry);
  }

  let baseXp = 0;
  for (const t of transactions) {
    const day = isoToLocalDateKey(t.createdAt);
    if (day < start) baseXp += t.amount;
    else {
      const b = buckets.get(day);
      if (b) b.xp += t.amount;
    }
  }

  const list = [...buckets.values()];
  let running = baseXp;
  const cumulativeXp = list.map((b) => {
    running += b.xp;
    return { date: b.date, xp: running };
  });

  const activeDays = list.filter((b) => b.entries > 0).length;
  const minutes = list.reduce((s, b) => s + b.minutes, 0);
  const daysWithMinutes = list.filter((b) => b.minutes > 0).length;

  return {
    start,
    end: today,
    days: list,
    totals: {
      entries: inRange.length,
      minutes,
      activeDays,
      xp: list.reduce((s, b) => s + b.xp, 0),
      avgMinutesPerActiveDay: daysWithMinutes ? Math.round(minutes / daysWithMinutes) : 0,
    },
    cumulativeXp,
    bySubSkill: [...bySub.values()].sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name, 'es')),
    hasDurations,
  };
}

/** Semanas (lunes a domingo) que cubren el rango, para el mapa de constancia. */
export function weeksGrid(start: string, end: string): Array<Array<string | null>> {
  const out: Array<Array<string | null>> = [];
  const first = new Date(`${start}T00:00:00`);
  const offset = (first.getDay() + 6) % 7;
  let week: Array<string | null> = Array.from({ length: offset }, () => null);
  for (const day of dateRange(start, end)) {
    week.push(day);
    if (week.length === 7) {
      out.push(week);
      week = [];
    }
  }
  if (week.length) out.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
  return out;
}
