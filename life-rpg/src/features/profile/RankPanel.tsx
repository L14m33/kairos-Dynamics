import { useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, CircleCheck, CircleDashed, Crown, Swords } from 'lucide-react';
import type { ProgressSnapshot } from '@/domain/progress';
import { STATUS_INFO } from '@/domain/questLabels';
import { RANK_INFO, RANK_ORDER } from '@/domain/ranks';
import type { Rank } from '@/domain/schemas';
import { useCelebrate } from '@/hooks/useCelebrate';
import { cn } from '@/lib/cn';
import { formatDeadline, formatLongDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { isOpenTrial, loadRankStatus, type RankStatus } from '@/services/rankService';
import { requestRankTrial } from '@/services/rewardFlow';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';
import { RankEmblem } from '@/components/game/RankEmblem';

/** Rango actual, escalera E → S, hitos del siguiente rango y estado de su Prueba de Rango. */
export function RankPanel({ progress }: { progress: ProgressSnapshot }) {
  const status = useLiveQuery(loadRankStatus, []);
  const info = RANK_INFO[progress.rank];

  return (
    <Panel title="Rango" icon={Crown}>
      <div className="flex items-center gap-4">
        <RankEmblem rank={progress.rank} size="md" />
        <div className="min-w-0">
          <p className="font-hud text-lg font-semibold uppercase tracking-[0.08em] text-ink-50">
            Rango {progress.rank} · {info.title}
          </p>
          <p className="text-sm text-ink-300">{info.description}</p>
        </div>
      </div>

      <RankLadder rank={progress.rank} />

      {!status ? null : status.target ? (
        <TargetSection status={status} />
      ) : (
        <p className="mt-4 text-sm text-gold-300">Alcanzaste el rango máximo. Tu leyenda ya está escrita.</p>
      )}

      {status && status.passed.length ? (
        <div className="mt-4 border-t border-arcane-400/12 pt-3">
          <p className="hud-label">Pruebas superadas</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {status.passed.map((p) => (
              <li key={p.questId} className="flex items-center gap-2">
                <Check size={16} className="shrink-0 text-success-400" aria-hidden />
                <Link to={`/quests/${p.questId}`} className="text-ink-100 underline decoration-arcane-400/40 underline-offset-2 hover:text-arcane-200">
                  Rango {p.rank} · {RANK_INFO[p.rank].title}
                </Link>
                {p.completedAt ? <span className="ml-auto shrink-0 text-xs text-ink-400">{formatLongDate(p.completedAt)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}

/** Escalera de rangos: superados, actual y por venir. */
function RankLadder({ rank }: { rank: Rank }) {
  const current = RANK_ORDER.indexOf(rank);
  return (
    <ol className="mt-4 grid grid-cols-6 gap-1" aria-label="Escalera de rangos">
      {RANK_ORDER.map((r, i) => {
        const state = i < current ? 'passed' : i === current ? 'current' : i === current + 1 ? 'next' : 'locked';
        const color = RANK_INFO[r].color;
        return (
          <li key={r} className="flex flex-col items-center gap-1">
            <span
              className={cn(
                'hex-clip grid size-9 place-items-center font-display text-sm font-bold',
                state === 'locked' && 'opacity-35',
                state === 'next' && 'opacity-70',
              )}
              style={{
                background: state === 'current' || state === 'passed' ? `linear-gradient(160deg, ${color}, ${color}44)` : 'rgb(13 21 43 / 0.9)',
                color: state === 'current' || state === 'passed' ? '#060a16' : color,
                boxShadow: state === 'current' ? `0 0 14px ${color}` : undefined,
              }}
              aria-hidden
            >
              {r}
            </span>
            <span className={cn('text-[0.625rem] font-semibold uppercase tracking-[0.06em]', state === 'current' ? 'text-ink-100' : 'text-ink-500')}>
              {state === 'passed' ? 'Superado' : state === 'current' ? 'Actual' : state === 'next' ? 'Siguiente' : '—'}
            </span>
            <span className="sr-only">
              Rango {r} ({RANK_INFO[r].title}): {state === 'passed' ? 'superado' : state === 'current' ? 'actual' : state === 'next' ? 'siguiente' : 'bloqueado'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TargetSection({ status }: { status: RankStatus }) {
  const target = status.target!;
  const trial = status.trial && isOpenTrial(status.trial) ? status.trial : undefined;
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    try {
      const events = await requestRankTrial();
      if (events.length) celebrate(events);
      else toast.push({ tone: 'info', title: 'No se generó la prueba', message: 'Revisa que cumplas todos los hitos y que no haya otra prueba abierta.' });
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo generar la prueba', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3">
      {trial ? (
        <div className="rounded-xl border border-mystic-400/40 bg-mystic-500/10 p-3">
          <p className="flex items-center gap-2 font-hud text-xs font-semibold uppercase tracking-[0.14em] text-mystic-200">
            <Swords size={14} aria-hidden /> Prueba de Rango {target}
          </p>
          <p className="mt-1 font-semibold text-ink-50">{trial.title}</p>
          <p className="mt-0.5 text-sm text-ink-300">
            Estado: {STATUS_INFO[trial.status].label}
            {trial.deadline && trial.status !== 'rejected' ? ` · ${formatDeadline(trial.deadline).text}` : ''}
          </p>
          {trial.status === 'rejected' ? (
            <p className="mt-1 text-sm text-ink-400">La rechazaste. Puedes reconsiderarla cuando quieras: el rango te espera.</p>
          ) : null}
          <ButtonLink to={`/quests/${trial.id}`} size="sm" variant="primary" iconRight={ArrowRight} className="mt-2.5">
            {trial.status === 'available' ? 'Ver y aceptar la prueba' : 'Ir a la prueba'}
          </ButtonLink>
        </div>
      ) : status.ready ? (
        <div className="rounded-xl border border-success-400/35 bg-success-400/8 p-3">
          <p className="font-semibold text-success-300">Cumples todos los hitos del rango {target}.</p>
          <p className="mt-0.5 text-sm text-ink-300">
            {status.trial ? 'Archivaste la prueba anterior. Genera un nuevo intento cuando estés listo.' : 'Genera tu Prueba de Rango para ascender.'}
          </p>
          <Button size="sm" variant="primary" icon={Swords} className="mt-2.5" loading={busy} onClick={generate}>
            Generar Prueba de Rango {target}
          </Button>
        </div>
      ) : null}

      <div>
        <p className="hud-label">Hitos para la Prueba de Rango {target}</p>
        <ul className="mt-2 space-y-1.5">
          {status.checks.map((c) => (
            <li key={c.id} className="flex items-center gap-2.5 text-sm">
              {c.met ? (
                <CircleCheck size={18} className="shrink-0 text-success-400" aria-label="Cumplido" />
              ) : (
                <CircleDashed size={18} className="shrink-0 text-ink-500" aria-label="Pendiente" />
              )}
              <span className={c.met ? 'text-ink-200' : 'text-ink-300'}>{c.label}</span>
              <span className="ml-auto shrink-0 tabular-nums text-ink-400">
                {formatNumber(Math.min(c.current, c.required))} / {formatNumber(c.required)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-400">
          El rango no se gana solo con XP: al cumplir los hitos, THE SYSTEM genera una Prueba de Rango que debes superar con evidencia y evaluación.
        </p>
      </div>
    </div>
  );
}
