import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-2xl border border-dashed border-arcane-400/25 px-5 py-8 text-center', className)}>
      <span className="grid size-12 place-items-center rounded-xl bg-arcane-500/10 text-arcane-300 shadow-[0_0_24px_-6px_rgb(59_134_255/0.6)]">
        <Icon size={24} aria-hidden />
      </span>
      <p className="font-hud text-sm font-semibold uppercase tracking-[0.14em] text-ink-200">{title}</p>
      {children ? <div className="max-w-sm text-sm text-ink-400">{children}</div> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
