import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { History, NotebookPen, ScrollText, SearchX, ShieldCheck } from 'lucide-react';
import { db } from '@/db/db';
import { SKILL_IDS, type SkillId, type XPTransaction } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { cn } from '@/lib/cn';
import { addDays, formatLongDate, formatTime, isoToLocalDateKey, toLocalDateKey } from '@/lib/dates';
import { formatNumber, formatXpGain } from '@/lib/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkillBadge } from '@/components/game/SkillBadge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineLoading } from '@/components/ui/LoadingScreen';

const PAGE = 40;
const LINK = '-my-1 inline-block py-1 font-semibold text-arcane-300 underline decoration-arcane-400/40 underline-offset-2 hover:text-ink-100';
type SourceFilter = 'all' | XPTransaction['sourceType'];

const SOURCES: Array<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Todo' },
  { value: 'quest', label: 'Misiones' },
  { value: 'daily_log', label: 'Diario' },
];

interface LedgerData {
  transactions: XPTransaction[];
  questTitles: Map<string, string>;
  logActivities: Map<string, string>;
}

async function loadLedger(): Promise<LedgerData> {
  const [transactions, quests, logs] = await Promise.all([db.xpTransactions.orderBy('createdAt').reverse().toArray(), db.quests.toArray(), db.dailyLogs.toArray()]);
  return {
    transactions,
    questTitles: new Map(quests.map((q) => [q.id, q.title])),
    logActivities: new Map(logs.map((l) => [l.id, l.activity])),
  };
}

function dayLabel(key: string, today: string): string {
  if (key === today) return 'Hoy';
  if (key === addDays(today, -1)) return 'Ayer';
  return formatLongDate(key);
}

/** Libro de XP: cada recompensa con su origen, misión o registro, skill, cantidad, fecha y motivo. */
export default function XpHistoryPage() {
  const data = useLiveQuery(loadLedger, []);
  const [skill, setSkill] = useState<SkillId | 'all'>('all');
  const [source, setSource] = useState<SourceFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  const today = toLocalDateKey();

  const filtered = useMemo(
    () => (data?.transactions ?? []).filter((t) => (skill === 'all' || t.skillId === skill) && (source === 'all' || t.sourceType === source)),
    [data, skill, source],
  );
  const totals = useMemo(() => {
    const weekStart = addDays(today, -6);
    let total = 0;
    let week = 0;
    for (const t of filtered) {
      total += t.amount;
      if (isoToLocalDateKey(t.createdAt) >= weekStart) week += t.amount;
    }
    return { total, week };
  }, [filtered, today]);
  const groups = useMemo(() => {
    const out: Array<{ key: string; items: XPTransaction[]; sum: number }> = [];
    for (const t of filtered.slice(0, limit)) {
      const key = isoToLocalDateKey(t.createdAt);
      let group = out.at(-1);
      if (!group || group.key !== key) {
        group = { key, items: [], sum: 0 };
        out.push(group);
      }
      group.items.push(t);
      group.sum += t.amount;
    }
    return out;
  }, [filtered, limit]);

  const resetPage = () => setLimit(PAGE);

  return (
    <div className="page space-y-4">
      <PageHeader kicker="[ XP LEDGER ]" title="Historial de XP" back="/profile" subtitle="Cada punto de experiencia, con su origen y su motivo." />

      {!data ? (
        <InlineLoading />
      ) : data.transactions.length === 0 ? (
        <EmptyState icon={History} title="Aún no hay XP registrada">
          La XP solo se gana aprobando la evaluación de una misión con evidencia o registrando en el diario lo que aprendiste. Aquí verás cada recompensa.
        </EmptyState>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2">
            <Tile label="XP total" value={formatNumber(totals.total)} />
            <Tile label="Últimos 7 días" value={formatNumber(totals.week)} />
            <Tile label="Recompensas" value={formatNumber(filtered.length)} />
          </dl>

          <div className="space-y-2">
            <div className="scroll-x -mx-1 flex gap-2 px-1 pb-1" role="group" aria-label="Filtrar por skill">
              <button
                type="button"
                className="chip shrink-0"
                aria-pressed={skill === 'all'}
                onClick={() => {
                  setSkill('all');
                  resetPage();
                }}
              >
                Todas las skills
              </button>
              {SKILL_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="chip shrink-0"
                  aria-pressed={skill === id}
                  onClick={() => {
                    setSkill(id);
                    resetPage();
                  }}
                >
                  <SkillBadge skillId={id} size="xs" className="-ml-1.5" />
                  {SKILLS[id].name}
                </button>
              ))}
            </div>
            <div className="flex gap-2" role="group" aria-label="Filtrar por origen">
              {SOURCES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className="chip"
                  aria-pressed={source === s.value}
                  onClick={() => {
                    setSource(s.value);
                    resetPage();
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Sin recompensas con estos filtros"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSkill('all');
                    setSource('all');
                  }}
                >
                  Quitar filtros
                </Button>
              }
            />
          ) : (
            groups.map((group) => (
              <section key={group.key} aria-labelledby={`day-${group.key}`} className="holo-flat p-3">
                <h2 id={`day-${group.key}`} className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="hud-label">{dayLabel(group.key, today)}</span>
                  <span className="font-hud text-sm font-semibold text-aether-300">{formatXpGain(group.sum)}</span>
                </h2>
                <ul className="divide-y divide-arcane-400/10">
                  {group.items.map((t) => (
                    <LedgerRow key={t.id} tx={t} data={data} />
                  ))}
                </ul>
              </section>
            ))
          )}

          {filtered.length > limit ? (
            <Button variant="secondary" block onClick={() => setLimit((n) => n + PAGE)}>
              Mostrar más ({formatNumber(filtered.length - limit)} restantes)
            </Button>
          ) : null}

          <p className="flex gap-2 text-xs text-ink-400">
            <ShieldCheck size={16} className="shrink-0 text-success-400" aria-hidden />
            Cada recompensa tiene una clave única: no se puede cobrar dos veces. La XP nunca se resta por descansar ni por inactividad.
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-arcane-400/15 bg-void-950/40 px-3 py-2">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-400">{label}</dt>
      <dd className="mt-0.5 font-hud text-lg font-semibold text-ink-50">{value}</dd>
    </div>
  );
}

function LedgerRow({ tx, data }: { tx: XPTransaction; data: LedgerData }) {
  const questTitle = tx.questId ? data.questTitles.get(tx.questId) : undefined;
  const logActivity = tx.logId ? data.logActivities.get(tx.logId) : undefined;
  return (
    <li className="flex items-start gap-3 py-2.5">
      <SkillBadge skillId={tx.skillId} size="sm" className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] leading-snug text-ink-100">{tx.reason}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-400">
          <span className={cn('inline-flex items-center gap-1 font-semibold', tx.sourceType === 'quest' ? 'text-mystic-300' : 'text-arcane-300')}>
            {tx.sourceType === 'quest' ? <ScrollText size={12} aria-hidden /> : <NotebookPen size={12} aria-hidden />}
            {tx.sourceType === 'quest' ? 'Misión' : 'Diario'}
          </span>
          {tx.questId ? (
            questTitle ? (
              <Link to={`/quests/${tx.questId}`} aria-label={`Ver misión «${questTitle}»`} className={LINK}>
                Ver misión
              </Link>
            ) : (
              <span>misión eliminada</span>
            )
          ) : tx.logId ? (
            logActivity ? (
              <Link to={`/skills/${tx.skillId}?tab=diario`} aria-label={`Ver diario «${logActivity}»`} className={LINK}>
                Ver diario
              </Link>
            ) : (
              <span>registro eliminado</span>
            )
          ) : null}
          <span>
            {SKILLS[tx.skillId].name} · {formatTime(tx.createdAt)}
          </span>
        </p>
      </div>
      <span className="shrink-0 font-hud text-sm font-semibold text-aether-300">{formatXpGain(tx.amount)}</span>
    </li>
  );
}
