import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  block?: boolean;
  children?: ReactNode;
}

function classesFor({ variant = 'secondary', size = 'md', block }: CommonProps, iconOnly: boolean, className?: string) {
  return cn(
    'btn',
    `btn-${variant}`,
    size === 'sm' && 'btn-sm',
    size === 'lg' && 'btn-lg',
    block && 'btn-block',
    iconOnly && 'btn-icon',
    className,
  );
}

export interface ButtonProps extends CommonProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  loading?: boolean;
}

export function Button({ variant, size, icon: Icon, iconRight: IconRight, block, loading, children, className, disabled, type = 'button', ...rest }: ButtonProps) {
  const iconOnly = !children && !!Icon;
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <button
      type={type}
      className={classesFor({ variant, size, block }, iconOnly, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <LoaderCircle size={iconSize} className="animate-spin" aria-hidden /> : Icon ? <Icon size={iconSize} aria-hidden /> : null}
      {children}
      {IconRight && !loading ? <IconRight size={iconSize} aria-hidden /> : null}
    </button>
  );
}

export interface ButtonLinkProps extends CommonProps, Omit<LinkProps, 'children'> {}

/** Enlace con apariencia de botón (navegación real, no un botón decorativo). */
export function ButtonLink({ variant, size, icon: Icon, iconRight: IconRight, block, children, className, ...rest }: ButtonLinkProps) {
  const iconOnly = !children && !!Icon;
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <Link className={classesFor({ variant, size, block }, iconOnly, className)} {...rest}>
      {Icon ? <Icon size={iconSize} aria-hidden /> : null}
      {children}
      {IconRight ? <IconRight size={iconSize} aria-hidden /> : null}
    </Link>
  );
}
