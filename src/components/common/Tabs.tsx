import { cn } from '@/utils/cn';

export interface TabOption<T extends string> {
  value: T;
  label: string;
}

/** An underlined tab row (not boxed). Scrolls sideways when it does not fit. */
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-6 overflow-x-auto border-b border-rule [scrollbar-width:none]"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => {
              onChange(option.value);
            }}
            className={cn(
              'relative min-h-[var(--touch)] whitespace-nowrap text-sm transition-colors duration-[var(--dur-short)]',
              'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
              selected
                ? "font-semibold text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-pill after:bg-accent-text after:content-['']"
                : 'font-medium text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
