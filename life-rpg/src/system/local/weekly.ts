/**
 * Informe semanal. Los datos SIEMPRE los calcula la app a partir del libro de
 * XP, los diarios y las evaluaciones; un proveedor de IA, si lo hay, solo los
 * comenta. Nunca se resta nada por descansar.
 */
import { ACHIEVEMENTS_BY_ID } from '@/domain/achievements';
import { SKILL_IDS, type AchievementUnlock, type DailyLog, type Evaluation, type Quest, type SkillId, type XPTransaction } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addDays, isoToLocalDateKey, weekKeyStart } from '@/lib/dates';
import { truncate } from '@/lib/text';
import type { WeeklyInsights, WeeklyStats } from '../contract';

export interface WeeklyData {
  /** Semana ISO («2026-W51»). */
  week: string;
  today: string;
  /** Fecha (AAAA-MM-DD) en que despertó el jugador: antes no hay semana anterior que comparar. */
  since: string;
  transactions: XPTransaction[];
  logs: DailyLog[];
  quests: Pick<Quest, 'id' | 'title' | 'skillId'>[];
  evaluations: Evaluation[];
  achievements: AchievementUnlock[];
}

const emptyXp = (): Record<SkillId, number> => Object.fromEntries(SKILL_IDS.map((id) => [id, 0])) as Record<SkillId, number>;

function windowStats(data: WeeklyData, start: string, end: string) {
  const inRange = (date: string) => date >= start && date <= end;
  const tx = data.transactions.filter((t) => inRange(isoToLocalDateKey(t.createdAt)));
  const logs = data.logs.filter((l) => inRange(l.date));
  const days = new Set([...tx.map((t) => isoToLocalDateKey(t.createdAt)), ...logs.map((l) => l.date)]);
  return { tx, logs, activeDays: days.size, xpTotal: tx.reduce((s, t) => s + t.amount, 0) };
}

export function computeWeeklyStats(data: WeeklyData): WeeklyStats {
  const start = weekKeyStart(data.week);
  const end = addDays(start, 6);
  const inWeek = (iso: string) => {
    const d = isoToLocalDateKey(iso);
    return d >= start && d <= end;
  };
  const current = windowStats(data, start, end);

  const xpBySkill = emptyXp();
  for (const t of current.tx) xpBySkill[t.skillId] += t.amount;

  const questById = new Map(data.quests.map((q) => [q.id, q]));
  const evaluations = data.evaluations.filter((e) => inWeek(e.createdAt));
  const questsCompleted = evaluations
    .filter((e) => e.passed)
    .map((e) => {
      const q = questById.get(e.questId);
      return { title: truncate(q?.title ?? 'Misión', 120), skillId: q?.skillId ?? 'strategy', xp: Math.max(0, e.xpGranted) };
    })
    .slice(0, 50);

  const topEntry = SKILL_IDS.map((id) => [id, xpBySkill[id]] as const).sort((a, b) => b[1] - a[1])[0];
  const activeSkills = new Set<SkillId>([...current.tx.map((t) => t.skillId), ...current.logs.map((l) => l.skillId)]);
  const lastActivity = (id: SkillId) =>
    [...data.logs.filter((l) => l.skillId === id).map((l) => l.date), ...data.transactions.filter((t) => t.skillId === id).map((t) => isoToLocalDateKey(t.createdAt))]
      .filter((d) => d <= end)
      .sort()
      .at(-1) ?? '';
  const neglected = SKILL_IDS.filter((id) => !activeSkills.has(id)).sort((a, b) => lastActivity(a).localeCompare(lastActivity(b)));

  const sortedLogs = [...current.logs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const learnings = sortedLogs
    .filter((l) => (l.learning ?? '').trim().length >= 20)
    .slice(0, 5)
    .map((l) => ({ skillId: l.skillId, text: truncate(l.learning!.trim(), 240) }));
  const reflective = current.logs.filter((l) => (l.reflection ?? '').trim().length >= 20).length;

  const prevStart = addDays(start, -7);
  const prevEnd = addDays(start, -1);
  const previous = data.since > prevEnd ? null : windowStats(data, prevStart, prevEnd);

  return {
    week: data.week,
    start,
    end,
    partial: data.today <= end,
    xpTotal: current.xpTotal,
    xpBySkill,
    logs: current.logs.length,
    activeDays: current.activeDays,
    questsCompleted,
    evaluations: { passed: evaluations.filter((e) => e.passed).length, failed: evaluations.filter((e) => !e.passed).length },
    achievements: data.achievements
      .filter((a) => inWeek(a.unlockedAt))
      .map((a) => ACHIEVEMENTS_BY_ID.get(a.id)?.name ?? a.id)
      .slice(0, 30),
    topSkill: topEntry && topEntry[1] > 0 ? topEntry[0] : undefined,
    neglected,
    learnings,
    reflectionRatio: current.logs.length ? Math.round((reflective / current.logs.length) * 100) / 100 : undefined,
    previous: previous ? { xpTotal: previous.xpTotal, logs: previous.logs.length, activeDays: previous.activeDays } : null,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const names = (ids: SkillId[]) => ids.map((id) => SKILLS[id].name).join(' y ');

/** Lectura del informe con reglas locales (sin IA). */
export function localWeeklyInsights(stats: WeeklyStats): WeeklyInsights {
  const highlights: string[] = [];
  const recommendations: string[] = [];
  const active = stats.xpTotal > 0 || stats.logs > 0;

  if (!active) {
    highlights.push(`${stats.partial ? 'Esta semana aún no hay' : 'No hubo'} actividad registrada. Descansar no te quita progreso: tu nivel sigue intacto.`);
  } else {
    highlights.push(`Ganaste ${stats.xpTotal} XP en ${plural(stats.activeDays, 'día activo', 'días activos')} con ${plural(stats.logs, 'registro', 'registros')} en tus diarios.`);
    if (stats.previous) {
      const diff = stats.xpTotal - stats.previous.xpTotal;
      if (diff > 0) highlights.push(`Son ${diff} XP más que la semana anterior.`);
      else if (diff < 0 && !stats.partial) highlights.push(`Fueron ${-diff} XP menos que la semana anterior; los ritmos cambian y está bien.`);
    }
    if (stats.topSkill) highlights.push(`Tu skill más entrenada fue ${SKILLS[stats.topSkill].name} (${stats.xpBySkill[stats.topSkill]} XP).`);
  }
  if (stats.questsCompleted.length) {
    const titles = stats.questsCompleted.slice(0, 2).map((q) => `«${truncate(q.title, 50)}»`).join(', ');
    highlights.push(`Completaste ${plural(stats.questsCompleted.length, 'misión', 'misiones')}: ${titles}${stats.questsCompleted.length > 2 ? '…' : '.'}`);
  }
  if (stats.achievements.length) highlights.push(`Logros desbloqueados: ${stats.achievements.slice(0, 3).join(', ')}.`);

  const neglectedNow = stats.neglected.slice(0, 2);
  if (neglectedNow.length && active) recommendations.push(`Dedica una sesión breve a ${names(neglectedNow)}: 15 minutos bastan para retomar.`);
  if (stats.evaluations.failed > 0) {
    recommendations.push(
      `${plural(stats.evaluations.failed, 'evaluación no superada', 'evaluaciones no superadas')}: repasa los criterios no cumplidos y reinténtalo con evidencia nueva.`,
    );
  }
  if (stats.logs >= 3 && (stats.reflectionRatio ?? 1) < 0.5) {
    recommendations.push('Añade una reflexión a tus registros: escribir qué harías distinto consolida lo aprendido.');
  }
  if (!active) recommendations.push('Retoma con algo pequeño: un registro de 15 minutos en la skill que más te apetezca.');
  else if (stats.activeDays < 3 && !stats.partial) recommendations.push('Apunta a 3 días activos la próxima semana con sesiones cortas; la constancia pesa más que la intensidad.');
  else if (stats.activeDays >= 5) recommendations.push('Ritmo excelente. Si te sientes cómodo, sube la dificultad de una misión.');
  if (!recommendations.length) recommendations.push('Elige una misión principal para la próxima semana y divídela en pasos de 30 minutos.');

  return { highlights: highlights.slice(0, 6), recommendations: recommendations.slice(0, 6) };
}
