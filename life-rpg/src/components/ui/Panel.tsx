import type { HTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  as?: 'section' | 'div' | 'article' | 'aside';
  title?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  variant?: 'default' | 'system' | 'flat';
  corners?: boolean;
  padded?: boolean;
  headingLevel?: 2 | 3;
}

/** Panel holográfico: el contenedor principal de la interfaz. */
export function Panel({
  as: Tag = 'section',
  title,
  icon: Icon,
  action,
  variant = 'default',
  corners = false,
  padded = true,
  headingLevel = 2,
  className,
  children,
  ...rest
}: PanelProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <Tag
      className={cn(
        variant === 'flat' ? 'holo-flat' : 'holo',
        variant === 'system' && 'holo-system',
        corners && 'hud-corners',
        padded && 'p-4',
        className,
      )}
      {...rest}
    >
      {(title || action) && (
        <header className="mb-3 flex min-h-8 items-center justify-between gap-3">
          {title ? (
            <Heading className="hud-label flex items-center gap-2">
              {Icon ? <Icon size={16} aria-hidden className="text-aether-400" /> : null}
              {title}
            </Heading>
          ) : (
            <span />
          )}
          {action}
        </header>
      )}
      {children}
    </Tag>
  );
}
