import { Check, ChevronDown, Search } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { BottomSheet } from '@/components/common/Overlay';
import { cn } from '@/utils/cn';

export interface PickerOption<T extends string | number> {
  value: T;
  label: string;
  detail?: string;
  icon?: ReactNode;
  /** Indents the option (a subcategory under its category). */
  indent?: boolean;
}

/**
 * A field that opens a searchable bottom-sheet list (UI_DESIGN_GUIDELINES §18): categories,
 * accounts, payment methods.
 */
export function PickerField<T extends string | number>({
  label,
  required = false,
  options,
  value,
  onChange,
  placeholder = 'Choose',
  error,
  help,
  searchable = true,
}: {
  label: string;
  required?: boolean;
  options: readonly PickerOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  error?: string | undefined;
  help?: ReactNode;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const labelId = useId();
  const messageId = useId();
  const selected = options.find((o) => o.value === value);
  const visible = query.trim()
    ? options.filter((o) => `${o.label} ${o.detail ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <div className="grid gap-1">
      <span id={labelId} className="text-sm font-medium text-ink-2">
        {label}
        {required ? (
          <span className="ml-0.5 text-error" aria-hidden="true">
            *
          </span>
        ) : null}
      </span>
      <button
        type="button"
        aria-labelledby={labelId}
        aria-describedby={messageId}
        aria-haspopup="dialog"
        aria-invalid={error ? true : undefined}
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
        className={cn(
          'squircle flex min-h-[var(--control-h)] w-full items-center justify-between gap-2 rounded-inner bg-paper-2 px-4 text-left',
          'shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus-visible:shadow-[inset_0_0_0_2px_var(--color-focus)] focus-visible:outline-none',
          error && 'shadow-[inset_0_0_0_2px_var(--color-error)]',
        )}
      >
        <span className={cn('flex min-w-0 items-center gap-2', !selected && 'text-muted')}>
          {selected?.icon}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </button>
      <p id={messageId} className={cn('min-h-[1lh] text-sm', error ? 'text-error' : 'text-muted')}>
        {error ?? help}
      </p>
      <BottomSheet
        open={open}
        title={label}
        onClose={() => {
          setOpen(false);
        }}
      >
        {searchable && options.length > 7 ? (
          <div className="mb-2 flex min-h-[var(--control-h)] items-center gap-2 rounded-inner bg-paper-3 px-3">
            <Search className="size-5 text-muted" aria-hidden="true" />
            <input
              type="search"
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder="Search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              className="w-0 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
            />
          </div>
        ) : null}
        <ul className="divide-y divide-rule">
          {visible.map((option) => (
            <li key={String(option.value)}>
              <button
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  'flex min-h-[var(--row-1)] w-full items-center gap-3 rounded-inner px-2 text-left hover:bg-paper-3',
                  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                  option.indent && 'pl-8',
                )}
              >
                {option.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.detail ? (
                    <span className="block truncate text-sm text-muted">{option.detail}</span>
                  ) : null}
                </span>
                {option.value === value ? (
                  <Check className="size-5 text-accent-text" aria-label="Selected" />
                ) : null}
              </button>
            </li>
          ))}
          {visible.length === 0 ? <li className="py-6 text-center text-muted">Nothing matches</li> : null}
        </ul>
      </BottomSheet>
    </div>
  );
}
