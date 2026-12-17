import type { Rank } from '@/domain/schemas';
import { RANK_INFO } from '@/domain/ranks';
import { cn } from '@/lib/cn';

const SIZES = {
  sm: { box: 'size-9', text: 'text-base' },
  md: { box: 'size-14', text: 'text-2xl' },
  lg: { box: 'size-24', text: 'text-5xl' },
} as const;

interface RankEmblemProps {
  rank: Rank;
  size?: keyof typeof SIZES;
  showTitle?: boolean;
  className?: string;
}

/** Emblema hexagonal del rango (E → S). */
export function RankEmblem({ rank, size = 'md', showTitle = false, className }: RankEmblemProps) {
  const info = RANK_INFO[rank];
  const s = SIZES[size];
  return (
    <span role="img" aria-label={`Rango ${rank}: ${info.title}`} className={cn('inline-flex flex-col items-center gap-1', className)}>
      <span className={cn('relative grid place-items-center', s.box)} style={{ filter: `drop-shadow(0 0 10px ${info.color}99)` }} aria-hidden>
        <span className="hex-clip absolute inset-0" style={{ background: `linear-gradient(160deg, ${info.color}, ${info.color}55)` }} />
        <span className="hex-clip absolute inset-[2px]" style={{ background: 'radial-gradient(circle at 50% 35%, #182447, #060a16)' }} />
        <span className={cn('relative font-display font-bold leading-none', s.text)} style={{ color: info.color, textShadow: `0 0 12px ${info.color}aa` }}>
          {rank}
        </span>
      </span>
      {showTitle ? (
        <span className="font-hud text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-300" aria-hidden>
          {info.title}
        </span>
      ) : null}
    </span>
  );
}
