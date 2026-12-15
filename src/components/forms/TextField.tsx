import { CircleAlert } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { cn } from '@/utils/cn';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'prefix'> {
  label: string;
  required?: boolean;
  help?: ReactNode;
  /** An error message replaces the help text and marks the field invalid. */
  error?: string | undefined;
  prefix?: ReactNode;
  suffix?: ReactNode;
  ref?: Ref<HTMLInputElement>;
  id?: string;
}

export function TextField({
  label,
  required = false,
  help,
  error,
  prefix,
  suffix,
  className,
  disabled,
  id,
  ref,
  inputMode,
  ...inputProps
}: TextFieldProps) {
  const autoId = useId();
  // Numbers and amounts use the app's own keypad (NumberKeypad.tsx), not the system keyboard.
  const keypad = inputMode === 'decimal' || inputMode === 'numeric' ? inputMode : undefined;
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;

  return (
    <div className={cn('grid min-w-0 gap-1', className)}>
      <label htmlFor={inputId} className="text-sm font-medium text-ink-2">
        {label}
        {required ? (
          <span className="ml-0.5 text-error" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div
        className={cn(
          'flex min-h-[var(--control-h)] min-w-0 items-center gap-2 rounded-inner bg-paper-2 px-4',
          'shadow-[inset_0_0_0_1px_var(--color-field-edge)] transition-shadow duration-[var(--dur-micro)]',
          'focus-within:shadow-[inset_0_0_0_2px_var(--color-focus)]',
          error &&
            'shadow-[inset_0_0_0_2px_var(--color-error)] focus-within:shadow-[inset_0_0_0_2px_var(--color-error)]',
          disabled && 'cursor-not-allowed opacity-55',
        )}
      >
        {prefix ? <span className="num text-muted">{prefix}</span> : null}
        <input
          ref={ref}
          id={inputId}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          inputMode={keypad ? 'none' : inputMode}
          data-keypad={keypad}
          className="w-0 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted disabled:cursor-not-allowed"
          {...inputProps}
        />
        {suffix}
      </div>
      <p
        id={messageId}
        className={cn('min-h-[1lh] text-sm', error ? 'flex items-center gap-1 text-error' : 'text-muted')}
      >
        {error ? (
          <>
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </>
        ) : (
          help
        )}
      </p>
    </div>
  );
}
