/**
 * Fechas. Los registros del diario usan la fecha LOCAL del jugador (AAAA-MM-DD),
 * no UTC: un registro hecho a las 23:30 pertenece a ese día para el jugador.
 */

const DAY_MS = 86_400_000;

export function nowIso(): string {
  return new Date().toISOString();
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Fecha local AAAA-MM-DD. */
export function toLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Fecha local a partir de un ISO con hora. */
export function isoToLocalDateKey(iso: string): string {
  return toLocalDateKey(new Date(iso));
}

/** Convierte AAAA-MM-DD a Date a medianoche local. */
export function parseLocalDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

/** Días transcurridos de b a a (a − b), sin efectos de horario de verano. */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(ay!, am! - 1, ad!) - Date.UTC(by!, bm! - 1, bd!)) / DAY_MS);
}

export function addDays(key: string, days: number): string {
  const d = parseLocalDate(key);
  d.setDate(d.getDate() + days);
  return toLocalDateKey(d);
}

/** Lunes de la semana de una fecha local. */
export function startOfWeek(key: string): string {
  const d = parseLocalDate(key);
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  return addDays(key, -dow);
}

/** Semana ISO 8601: AAAA-Www (las semanas empiezan en lunes). */
export function isoWeekKey(input: Date | string = new Date()): string {
  const base = typeof input === 'string' ? parseLocalDate(input) : input;
  const d = new Date(Date.UTC(base.getFullYear(), base.getMonth(), base.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(week)}`;
}

/** Lunes (fecha local) de una semana ISO «AAAA-Www». */
export function weekKeyStart(key: string): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!m) throw new Error(`Semana inválida: ${key}`);
  // El 4 de enero siempre cae en la semana 1.
  return addDays(startOfWeek(`${m[1]}-01-04`), (Number(m[2]) - 1) * 7);
}

/** Lista de fechas locales desde start hasta end (inclusive). */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const n = diffDays(end, start);
  for (let i = 0; i <= n; i++) out.push(addDays(start, i));
  return out;
}

const dateFmt = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' });
const longDateFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });

/** «mié, 17 dic» */
export function formatDay(key: string): string {
  return dateFmt.format(parseLocalDate(key));
}

/** «17 de diciembre de 2026» */
export function formatLongDate(keyOrIso: string): string {
  const d = keyOrIso.length === 10 ? parseLocalDate(keyOrIso) : new Date(keyOrIso);
  return longDateFmt.format(d);
}

/** «17 dic» */
export function formatShortDate(keyOrIso: string): string {
  const d = keyOrIso.length === 10 ? parseLocalDate(keyOrIso) : new Date(keyOrIso);
  return shortFmt.format(d);
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** «hace 5 min», «ayer», «hace 3 días». */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(iso).getTime();
  const min = Math.round(diffMs / 60_000);
  if (min < 1) return 'justo ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = diffDays(toLocalDateKey(now), isoToLocalDateKey(iso));
  if (days === 1) return 'ayer';
  if (days < 30) return `hace ${days} días`;
  return formatShortDate(iso);
}

/** Etiqueta para fecha límite: «vence hoy», «vence en 3 días», «venció hace 2 días». */
export function formatDeadline(deadline: string, today: string = toLocalDateKey()): { text: string; tone: 'ok' | 'soon' | 'late' } {
  const d = diffDays(deadline, today);
  if (d < 0) return { text: `venció hace ${-d} día${d === -1 ? '' : 's'}`, tone: 'late' };
  if (d === 0) return { text: 'vence hoy', tone: 'soon' };
  if (d === 1) return { text: 'vence mañana', tone: 'soon' };
  if (d <= 3) return { text: `vence en ${d} días`, tone: 'soon' };
  return { text: `vence el ${formatShortDate(deadline)}`, tone: 'ok' };
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
