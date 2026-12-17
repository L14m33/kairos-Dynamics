import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

interface FieldShellProps {
  label: ReactNode;
  error?: string;
  help?: ReactNode;
  required?: boolean;
  className?: string;
}

function describedBy(id: string, help?: ReactNode, error?: string) {
  return [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
}

function Shell({ id, label, error, help, required, className, children }: FieldShellProps & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
        {required ? (
          <span className="text-aether-400" aria-hidden>
            {' '}*
          </span>
        ) : null}
      </label>
      {children}
      {help ? (
        <p id={`${id}-help`} className="field-help">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type InputProps = FieldShellProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & { ref?: Ref<HTMLInputElement>; inputClassName?: string };

export function TextField({ label, error, help, required, className, id, inputClassName, ref, ...rest }: InputProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell id={fieldId} label={label} error={error} help={help} required={required} className={className}>
      <input
        ref={ref}
        id={fieldId}
        className={cn('field-input', inputClassName)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, help, error)}
        aria-required={required || undefined}
        {...rest}
      />
    </Shell>
  );
}

type TextAreaProps = FieldShellProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & { ref?: Ref<HTMLTextAreaElement> };

export function TextAreaField({ label, error, help, required, className, id, ref, rows = 3, ...rest }: TextAreaProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell id={fieldId} label={label} error={error} help={help} required={required} className={className}>
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        className="field-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, help, error)}
        aria-required={required || undefined}
        {...rest}
      />
    </Shell>
  );
}

type SelectProps = FieldShellProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & {
    ref?: Ref<HTMLSelectElement>;
    options: Array<{ value: string; label: string; disabled?: boolean }>;
    placeholder?: string;
  };

export function SelectField({ label, error, help, required, className, id, ref, options, placeholder, ...rest }: SelectProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell id={fieldId} label={label} error={error} help={help} required={required} className={className}>
      <select
        ref={ref}
        id={fieldId}
        className="field-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, help, error)}
        aria-required={required || undefined}
        {...rest}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </Shell>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}

/** Interruptor accesible (role="switch"). */
export function Switch({ checked, onChange, label, description, disabled, id }: SwitchProps) {
  const auto = useId();
  const switchId = id ?? auto;
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <label htmlFor={switchId} className="block text-[0.95rem] font-semibold text-ink-100">
          {label}
        </label>
        {description ? <p className="mt-0.5 text-sm text-ink-400">{description}</p> : null}
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors',
          checked ? 'border-arcane-400 bg-arcane-500/70 shadow-[0_0_14px_-2px_rgb(59_134_255/0.8)]' : 'border-void-500 bg-void-800',
          disabled && 'opacity-50',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'inline-block size-6 rounded-full bg-ink-50 shadow transition-transform',
            checked ? 'translate-x-7' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}
