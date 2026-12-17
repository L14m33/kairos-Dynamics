import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, ChartColumn, ChartLine, ChartNoAxesColumn, NotebookPen, Rows3 } from 'lucide-react';
import { buildSkillAnalytics, weeksGrid, type DayBucket, type SkillAnalytics } from '@/domain/analytics';
import type { SkillId } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ChoiceGroup } from '@/components/ui/ChoiceGroup';
import type { SkillJournal } from '@/features/journal/useJournal';
import { useReduceMotion } from '@/hooks/useData';
import { addDays, formatDay, formatMinutes, parseLocalDate, toLocalDateKey } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';

/** Color de la serie (validado contra la superficie oscura #0f182f). */
const SERIES = '#5596ff';
/** Rampa ordinal del mapa de constancia: 1, 2, 3 y 4+ registros (validada). */
const RAMP = ['#1d4fc0', '#2867eb', '#3b86ff', '#6aa6ff'] as const;
const SURFACE = '#0f182f';

type Range = 7 | 30 | 90;
type Metric = 'entries' | 'minutes';

const weekdayFmt = new Intl.DateTimeFormat('es', { weekday: 'short' });
const shortFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

function tickLabel(date: string, range: Range): string {
  const d = parseLocalDate(date);
  return range === 7 ? weekdayFmt.format(d).replace('.', '') : shortFmt.format(d).replace('.', '');
}

const entriesText = (n: number) => `${formatNumber(n)} registro${n === 1 ? '' : 's'}`;

interface SkillAnalyticsTabProps {
  skillId: SkillId;
  journal: SkillJournal;
  onNew: () => void;
}

/** D. ANALYTICS: actividad, constancia y evolución de una skill. */
export default function SkillAnalyticsTab({ skillId, journal, onNew }: SkillAnalyticsTabProps) {
  const [range, setRange] = useState<Range>(30);
  const [metric, setMetric] = useState<Metric>('entries');
  const reduceMotion = useReduceMotion();
  const today = toLocalDateKey();
  const a = useMemo(
    () => buildSkillAnalytics({ logs: journal.logs, transactions: journal.transactions, subSkills: journal.subSkills, today, days: range }),
    [journal.logs, journal.transactions, journal.subSkills, today, range],
  );

  if (journal.logs.length === 0 && journal.transactions.length === 0) {
    return (
      <EmptyState
        icon={ChartNoAxesColumn}
        title="Sin datos para analizar"
        action={
          <Button variant="primary" icon={NotebookPen} onClick={onNew}>
            Registrar actividad
          </Button>
        }
      >
        Tus gráficas de actividad, constancia y evolución de {SKILLS[skillId].name} aparecerán con tus primeros registros.
      </EmptyState>
    );
  }

  const activeMetric: Metric = a.hasDurations ? metric : 'entries';
  const empty = a.totals.entries === 0 && a.totals.xp === 0;

  return (
    <div className="space-y-4">
      {/* Un único filtro de periodo para todas las gráficas. */}
      <ChoiceGroup<Range>
        label="Periodo"
        value={range}
        onChange={setRange}
        className="flex gap-2"
        itemClassName="chip"
        choices={[7, 30, 90].map((d) => ({ value: d as Range, label: `Últimos ${d} días`, render: () => `${d} días` }))}
      />

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Registros" value={formatNumber(a.totals.entries)} />
        <Stat label="Días activos" value={formatNumber(a.totals.activeDays)} sub={`de ${range}`} />
        <Stat
          label="Tiempo registrado"
          value={a.totals.minutes ? formatMinutes(a.totals.minutes) : '—'}
          sub={a.totals.avgMinutesPerActiveDay ? `${a.totals.avgMinutesPerActiveDay} min por día activo` : undefined}
        />
        <Stat label="XP ganada" value={`+${formatNumber(a.totals.xp)}`} />
      </dl>

      {empty ? (
        <p className="rounded-xl border border-dashed border-arcane-400/25 p-4 text-center text-sm text-ink-400">
          Sin actividad en los últimos {range} días. Prueba con un periodo más largo.
        </p>
      ) : null}

      <ChartFrame
        title="Actividad por día"
        icon={ChartColumn}
        toolbar={
          a.hasDurations ? (
            <ChoiceGroup<Metric>
              label="Medida"
              value={activeMetric}
              onChange={setMetric}
              className="mb-3 flex gap-2"
              itemClassName="chip"
              choices={[
                { value: 'entries', label: 'Registros por día', render: () => 'Registros' },
                { value: 'minutes', label: 'Minutos por día', render: () => 'Minutos' },
              ]}
            />
          ) : null
        }
        table={<ActivityTable days={a.days} />}
      >
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={a.days} margin={{ top: 8, right: 4, bottom: 0, left: -14 }} barCategoryGap={range === 7 ? '28%' : 2}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(d: string) => tickLabel(d, range)}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={20}
            />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ fill: 'rgb(59 134 255 / 0.08)', stroke: 'none' }}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as DayBucket | undefined) : undefined;
                if (!d) return null;
                return (
                  <TooltipBox
                    lead={activeMetric === 'minutes' ? formatMinutes(d.minutes) : entriesText(d.entries)}
                    label={formatDay(d.date)}
                    extra={activeMetric === 'minutes' ? entriesText(d.entries) : d.minutes ? formatMinutes(d.minutes) : undefined}
                  />
                );
              }}
            />
            <Bar
              dataKey={activeMetric}
              name={activeMetric === 'minutes' ? 'Minutos' : 'Registros'}
              fill={SERIES}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={!reduceMotion}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>

      <ChartFrame title="Constancia" icon={CalendarDays} table={<ActivityTable days={a.days} />}>
        <ConsistencyMap a={a} />
      </ChartFrame>

      <ChartFrame title="Evolución de XP" icon={ChartLine} table={<XpTable a={a} />}>
        <XpChart a={a} range={range} reduceMotion={reduceMotion} />
      </ChartFrame>

      {a.bySubSkill.length > 0 ? (
        <Panel title="Por subhabilidad" icon={Rows3}>
          <SubSkillBars rows={a.bySubSkill} />
        </Panel>
      ) : null}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="holo-flat px-3.5 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-ink-50">
        {value}
        {sub ? <span className="mt-0.5 block text-xs font-normal text-ink-400">{sub}</span> : null}
      </dd>
    </div>
  );
}

/** Marco de gráfica con alternancia a vista de tabla (accesible y verificable). */
function ChartFrame({ title, icon, toolbar, table, children }: { title: string; icon: typeof ChartColumn; toolbar?: ReactNode; table: ReactNode; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel
      title={title}
      icon={icon}
      action={
        <button
          type="button"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
          className="text-sm font-semibold text-arcane-300 hover:text-arcane-200"
        >
          {asTable ? 'Ver gráfica' : 'Ver tabla'}
        </button>
      }
    >
      {!asTable ? toolbar : null}
      {asTable ? <div className="max-h-80 overflow-y-auto">{table}</div> : children}
    </Panel>
  );
}

function TooltipBox({ lead, label, extra }: { lead: string; label: string; extra?: string }) {
  return (
    <div className="rounded-lg border border-arcane-400/30 bg-void-900/95 px-3 py-2 shadow-lg backdrop-blur">
      <p className="text-sm font-semibold text-ink-50">{lead}</p>
      {extra ? <p className="text-xs text-ink-300">{extra}</p> : null}
      <p className="text-xs text-ink-400">{label}</p>
    </div>
  );
}

function ActivityTable({ days }: { days: DayBucket[] }) {
  const rows = [...days].filter((d) => d.entries > 0 || d.xp > 0).reverse();
  if (rows.length === 0) return <p className="text-sm text-ink-400">Sin días con actividad en este periodo.</p>;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Actividad por día (solo días con actividad)</caption>
      <thead>
        <tr className="text-left text-xs uppercase tracking-[0.08em] text-ink-400">
          <th scope="col" className="py-1.5 font-semibold">Fecha</th>
          <th scope="col" className="py-1.5 text-right font-semibold">Registros</th>
          <th scope="col" className="py-1.5 text-right font-semibold">Minutos</th>
          <th scope="col" className="py-1.5 text-right font-semibold">XP</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-arcane-400/10 tabular-nums text-ink-100">
        {rows.map((d) => (
          <tr key={d.date}>
            <th scope="row" className="py-1.5 text-left font-normal">{formatDay(d.date)}</th>
            <td className="py-1.5 text-right">{d.entries}</td>
            <td className="py-1.5 text-right">{d.minutes || '—'}</td>
            <td className="py-1.5 text-right">{d.xp ? `+${d.xp}` : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function XpTable({ a }: { a: SkillAnalytics }) {
  const rows = a.days
    .map((d, i) => ({ date: d.date, gained: d.xp, total: a.cumulativeXp[i]!.xp }))
    .filter((r) => r.gained > 0)
    .reverse();
  if (rows.length === 0) return <p className="text-sm text-ink-400">Sin XP ganada en este periodo.</p>;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">XP ganada por día y acumulada</caption>
      <thead>
        <tr className="text-left text-xs uppercase tracking-[0.08em] text-ink-400">
          <th scope="col" className="py-1.5 font-semibold">Fecha</th>
          <th scope="col" className="py-1.5 text-right font-semibold">XP del día</th>
          <th scope="col" className="py-1.5 text-right font-semibold">XP acumulada</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-arcane-400/10 tabular-nums text-ink-100">
        {rows.map((r) => (
          <tr key={r.date}>
            <th scope="row" className="py-1.5 text-left font-normal">{formatDay(r.date)}</th>
            <td className="py-1.5 text-right">+{formatNumber(r.gained)}</td>
            <td className="py-1.5 text-right">{formatNumber(r.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function XpChart({ a, range, reduceMotion }: { a: SkillAnalytics; range: Range; reduceMotion: boolean }) {
  const values = a.cumulativeXp.map((p) => p.xp);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const domain: [number, number] = lo === hi ? [Math.max(0, lo - 10), hi + 10] : [lo, hi];
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={a.cumulativeXp} margin={{ top: 8, right: 8, bottom: 0, left: -6 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickFormatter={(d: string) => tickLabel(d, range)} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={20} />
        <YAxis domain={domain} allowDecimals={false} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatNumber(v)} />
        <Tooltip
          cursor={{ stroke: 'rgb(140 185 255 / 0.35)', strokeWidth: 1 }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as { date: string; xp: number } | undefined) : undefined;
            return p ? <TooltipBox lead={`${formatNumber(p.xp)} XP`} label={`Acumulada al ${formatDay(p.date)}`} /> : null;
          }}
        />
        <Line
          type="monotone"
          dataKey="xp"
          name="XP acumulada"
          stroke={SERIES}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 5, fill: SERIES, stroke: SURFACE, strokeWidth: 2 }}
          isAnimationActive={!reduceMotion}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

const bucketColor = (entries: number) => (entries <= 0 ? undefined : RAMP[Math.min(entries, RAMP.length) - 1]);

/** Mapa de constancia: semanas en filas, de lunes a domingo. Navegable con flechas. */
function ConsistencyMap({ a }: { a: SkillAnalytics }) {
  const weeks = useMemo(() => weeksGrid(a.start, a.end), [a.start, a.end]);
  const byDate = useMemo(() => new Map(a.days.map((d) => [d.date, d])), [a.days]);
  const [selected, setSelected] = useState(a.end);
  const cells = useRef(new Map<string, HTMLButtonElement>());
  const current = byDate.get(selected) ?? byDate.get(a.end)!;

  const focusDate = (date: string) => {
    if (!byDate.has(date)) return;
    setSelected(date);
    cells.current.get(date)?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
    if (e.key in moves) focusDate(addDays(current.date, moves[e.key]!));
    else if (e.key === 'Home') focusDate(a.start);
    else if (e.key === 'End') focusDate(a.end);
    else return;
    e.preventDefault();
  };

  return (
    <div className="max-w-[22rem]">
      <div className="grid grid-cols-7 gap-1.5 pb-1 text-center text-[0.6875rem] font-semibold text-ink-400" aria-hidden>
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div role="grid" aria-label="Mapa de constancia: usa las flechas para recorrer los días" className="space-y-1.5">
        {weeks.map((week, wi) => (
          <div role="row" key={wi} className="grid grid-cols-7 gap-1.5">
            {week.map((date, di) => {
              if (!date) return <span key={`empty-${di}`} role="gridcell" aria-hidden className="aspect-square" />;
              const d = byDate.get(date)!;
              const isSelected = date === current.date;
              return (
                <button
                  key={date}
                  ref={(el) => {
                    if (el) cells.current.set(date, el);
                    else cells.current.delete(date);
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={isSelected ? 0 : -1}
                  aria-selected={isSelected}
                  aria-label={`${formatDay(date)}: ${entriesText(d.entries)}${d.minutes ? `, ${formatMinutes(d.minutes)}` : ''}`}
                  onMouseEnter={() => setSelected(date)}
                  onFocus={() => setSelected(date)}
                  onClick={() => setSelected(date)}
                  onKeyDown={onKey}
                  style={{ backgroundColor: bucketColor(d.entries) }}
                  className={cn(
                    'aspect-square w-full rounded-[5px] border transition-shadow',
                    d.entries > 0 ? 'border-transparent' : 'border-arcane-400/12 bg-void-800/70',
                    isSelected && 'ring-2 ring-ink-50 ring-offset-1 ring-offset-void-900',
                    date === a.end && !isSelected && 'border-aether-300/70',
                  )}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-100" aria-live="polite">
        <span className="font-semibold">{entriesText(current.entries)}</span>
        {current.minutes ? <span className="text-ink-300"> · {formatMinutes(current.minutes)}</span> : null}
        <span className="text-ink-400"> · {formatDay(current.date)}</span>
      </p>
      <div className="mt-2 flex items-center gap-1.5 text-xs text-ink-400">
        <span>Menos</span>
        <span className="size-3.5 rounded-[4px] border border-arcane-400/12 bg-void-800/70" aria-hidden />
        {RAMP.map((c) => (
          <span key={c} className="size-3.5 rounded-[4px]" style={{ backgroundColor: c }} aria-hidden />
        ))}
        <span>Más (1, 2, 3, 4+ registros)</span>
      </div>
    </div>
  );
}

function SubSkillBars({ rows }: { rows: SkillAnalytics['bySubSkill'] }) {
  const max = Math.max(1, ...rows.map((r) => r.entries));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink-100">{r.name}</span>
            <span className="shrink-0 text-ink-300">
              {entriesText(r.entries)}
              {r.minutes ? ` · ${formatMinutes(r.minutes)}` : ''}
            </span>
          </div>
          <div className="mt-1 h-3 w-full overflow-hidden rounded-r-[4px] bg-void-800/70" aria-hidden>
            <div className="h-full rounded-r-[4px]" style={{ width: `${(r.entries / max) * 100}%`, backgroundColor: SERIES }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
