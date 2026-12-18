import { Lightbulb, Sparkles, Target, TrendingUp } from 'lucide-react';
import { SKILL_IDS } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { formatNumber } from '@/lib/format';
import type { WeeklyReportPayload } from '@/system/payloads';

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-2 py-2.5 text-center">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="mt-0.5 font-hud text-xl font-bold text-ink-50">{value}</dd>
      {hint ? <dd className="text-[0.6875rem] text-ink-500">{hint}</dd> : null}
    </div>
  );
}

/** Informe semanal: los números los calcula la app; el texto es la lectura del proveedor (local o IA). */
export function WeeklyReportCard({ payload }: { payload: WeeklyReportPayload }) {
  const { stats, insights } = payload;
  const bySkill = SKILL_IDS.map((id) => ({ id, xp: stats.xpBySkill[id] })).filter((s) => s.xp > 0).sort((a, b) => b.xp - a.xp);
  const max = Math.max(1, ...bySkill.map((s) => s.xp));
  const idle = SKILL_IDS.filter((id) => stats.xpBySkill[id] === 0);

  return (
    <div className="mt-3 space-y-3">
      <dl className="grid grid-cols-4 divide-x divide-arcane-400/15 rounded-xl border border-arcane-400/15 bg-void-950/45">
        <Tile label="XP" value={formatNumber(stats.xpTotal)} hint={stats.previous ? `antes ${formatNumber(stats.previous.xpTotal)}` : undefined} />
        <Tile label="Días" value={`${stats.activeDays}/7`} hint="activos" />
        <Tile label="Registros" value={String(stats.logs)} />
        <Tile label="Misiones" value={String(stats.questsCompleted.length)} hint="superadas" />
      </dl>

      {bySkill.length ? (
        <figure className="rounded-xl border border-arcane-400/15 bg-void-950/40 p-3">
          <figcaption className="hud-label mb-2 flex items-center gap-1.5">
            <TrendingUp size={14} aria-hidden className="text-aether-400" /> XP por skill
          </figcaption>
          <ul className="space-y-2">
            {bySkill.map((s) => (
              <li key={s.id} className="grid grid-cols-[6.5rem_1fr_3.25rem] items-center gap-2 text-sm">
                <span className="truncate font-hud text-xs font-semibold tracking-[0.06em] text-ink-200">{SKILLS[s.id].name}</span>
                <span className="h-2 rounded-full bg-void-800" aria-hidden>
                  <span className="block h-2 rounded-full bg-aether-400" style={{ width: `${Math.max(4, (s.xp / max) * 100)}%` }} />
                </span>
                <span className="text-right font-hud text-xs font-semibold text-ink-100">{formatNumber(s.xp)} XP</span>
              </li>
            ))}
          </ul>
          {idle.length ? <p className="mt-2.5 text-xs text-ink-400">Sin XP esta semana: {idle.map((id) => SKILLS[id].name).join(', ')}.</p> : null}
        </figure>
      ) : null}

      {insights.highlights.length ? (
        <div>
          <p className="hud-label mb-1.5 flex items-center gap-1.5">
            <Sparkles size={14} aria-hidden className="text-aether-400" /> Lo más destacado
          </p>
          <ul className="list-disc space-y-1 pl-5 text-[0.9375rem] text-ink-100">
            {insights.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {insights.recommendations.length ? (
        <div>
          <p className="hud-label mb-1.5 flex items-center gap-1.5">
            <Target size={14} aria-hidden className="text-aether-400" /> Recomendaciones
          </p>
          <ul className="list-disc space-y-1 pl-5 text-[0.9375rem] text-ink-100">
            {insights.recommendations.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {stats.learnings.length ? (
        <div>
          <p className="hud-label mb-1.5 flex items-center gap-1.5">
            <Lightbulb size={14} aria-hidden className="text-aether-400" /> Aprendizajes de la semana
          </p>
          <ul className="space-y-1.5">
            {stats.learnings.map((l, i) => (
              <li key={i} className="rounded-lg border border-arcane-400/12 bg-void-900/40 px-3 py-2 text-sm text-ink-200">
                <span className="font-hud text-[0.6875rem] font-semibold tracking-[0.08em] text-mystic-300">{SKILLS[l.skillId].name}</span>
                <span className="mt-0.5 block">{l.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-xs text-ink-400">
        Datos calculados por la app a partir de tu historial de XP y tus diarios.{' '}
        {payload.origin === 'system_ai' ? 'Comentarios del proveedor de IA.' : 'Comentarios generados con reglas locales.'}
      </p>
    </div>
  );
}
