import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
  /** Id del panel controlado, para aria-controls. */
  panelId?: string;
}

/** Pestañas tipo «chip», desplazables en horizontal, con navegación por flechas. */
export function Tabs<T extends string>({ items, value, onChange, label, className, panelId }: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (index + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    refs.current[next]?.focus();
    onChange(items[next]!.id);
  };
  return (
    <div role="tablist" aria-label={label} className={cn('scroll-x -mx-1 flex gap-2 px-1 py-1', className)}>
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className="chip"
          >
            {item.label}
            {item.count !== undefined ? (
              <span className={cn('rounded-md px-1.5 text-xs', selected ? 'bg-white/15' : 'bg-arcane-500/15 text-arcane-300')}>{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
