import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface Choice<T extends string | number> {
  value: T;
  /** Nombre accesible de la opción. */
  label: string;
  render: (selected: boolean) => ReactNode;
}

interface ChoiceGroupProps<T extends string | number> {
  label: string;
  choices: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  itemClassName?: string;
}

/** Grupo de opciones exclusivas (role="radiogroup") con navegación por flechas. */
export function ChoiceGroup<T extends string | number>({ label, choices, value, onChange, className, itemClassName }: ChoiceGroupProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!forward && !back) return;
    e.preventDefault();
    const next = (index + (forward ? 1 : -1) + choices.length) % choices.length;
    refs.current[next]?.focus();
    onChange(choices[next]!.value);
  };
  const selectedIndex = Math.max(0, choices.findIndex((c) => c.value === value));
  return (
    <div role="radiogroup" aria-label={label} className={className}>
      {choices.map((choice, i) => {
        const selected = choice.value === value;
        return (
          <button
            key={String(choice.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={choice.label}
            tabIndex={i === selectedIndex ? 0 : -1}
            onClick={() => onChange(choice.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn('touch-manipulation', itemClassName)}
          >
            {choice.render(selected)}
          </button>
        );
      })}
    </div>
  );
}
