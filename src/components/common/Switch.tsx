import { useId } from 'react';
import { cn } from '@/utils/cn';

/** An on/off switch with its label. Periwinkle when on. */
export function Switch({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-h-[var(--touch)] items-center justify-between gap-4">
      <span className="min-w-0">
        <span id={id} className="block">
          {label}
        </span>
        {description ? <span className="block text-sm text-muted">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => {
          onChange(!checked);
        }}
        className={cn(
          'relative h-8 w-[52px] shrink-0 rounded-pill transition-colors duration-[var(--dur-short)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          checked ? 'bg-accent' : 'bg-paper-3 shadow-[inset_0_0_0_1px_var(--color-field-edge)]',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute left-1.5 top-1.5 size-5 rounded-pill transition-transform duration-[var(--dur-short)] ease-[var(--ease-in-out)]',
            checked ? 'translate-x-5 bg-accent-ink' : 'bg-muted',
          )}
        />
      </button>
    </div>
  );
}
