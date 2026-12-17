import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/utils/cn';

/**
 * A small whole number chosen with − and + (days before a due date, "every 1 month"): compact,
 * with 48dp buttons, instead of a full-width text box for one or two digits. Works as a spin
 * button for screen readers and the arrow keys.
 */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  unit,
  hideLabel = false,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Words after the number, e.g. "days before". */
  unit?: string;
  /** For a stepper inside a sentence-like row whose label is shown elsewhere. */
  hideLabel?: boolean;
  className?: string;
}) {
  const id = useId();
  const set = (next: number) => {
    onChange(Math.max(min, Math.min(max, next)));
  };
  const button =
    'grid size-[var(--touch)] place-items-center rounded-pill text-ink-2 hover:bg-paper-3 active:scale-95 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-focus';
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <span id={id} className={cn('text-sm font-medium text-ink-2', hideLabel && 'sr-only')}>
        {label}
      </span>
      <div className="flex items-center gap-1 rounded-pill bg-paper-3/60 ring-1 ring-field-edge">
        <button
          type="button"
          className={button}
          aria-label={`Fewer ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => {
            set(value - 1);
          }}
        >
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <span
          role="spinbutton"
          tabIndex={0}
          aria-labelledby={id}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuetext={unit ? `${String(value)} ${unit}` : String(value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
              event.preventDefault();
              set(value + 1);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
              event.preventDefault();
              set(value - 1);
            }
          }}
          className="num min-w-8 text-center text-base font-semibold focus-visible:rounded-inner focus-visible:outline-2 focus-visible:outline-focus"
        >
          {value}
        </span>
        <button
          type="button"
          className={button}
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => {
            set(value + 1);
          }}
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
