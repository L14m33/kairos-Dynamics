import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

interface ProgressBarProps {
  /** Valor entre 0 y max. */
  value: number;
  max?: number;
  /** Nombre accesible de la barra. */
  label: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Matiz HSL para teñir la barra con el color de una skill. */
  hue?: number;
  className?: string;
  /** Texto para lectores de pantalla, p. ej. «120 de 200 XP». */
  valueText?: string;
}

const heights = { xs: 'h-1.5', sm: 'h-2', md: 'h-3', lg: 'h-4' } as const;

export function ProgressBar({ value, max = 1, label, size = 'md', hue, className, valueText }: ProgressBarProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const pct = ratio * 100;
  const tint =
    hue === undefined
      ? undefined
      : {
          background: `linear-gradient(90deg, hsl(${hue} 85% 50%), hsl(${hue + 18} 95% 66%))`,
          boxShadow: `0 0 12px hsl(${hue} 95% 60% / 0.55)`,
        };
  return (
    <div
      className={cn('progress-track', heights[size], className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={valueText}
    >
      <motion.div
        className="progress-fill"
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        style={tint}
      />
    </div>
  );
}
