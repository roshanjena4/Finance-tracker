import { Info } from 'lucide-react';
import { useId, useState } from 'react';
import { BottomSheet } from '@/components/common/Overlay';
import type { AccountKind, PaymentMethodKind } from '@/domain/transactions/types';
import { cn } from '@/utils/cn';

export interface ChipMethod {
  id: number;
  name: string;
  kind: PaymentMethodKind;
  detail?: string | undefined;
}

/** The quick chips, in order; each finds the method it stands for among those that fit the account. */
const QUICK: { label: string; find: (m: ChipMethod, account: AccountKind | null) => boolean }[] = [
  { label: 'GPay', find: (m) => m.kind === 'upi' && /google\s*pay|gpay/i.test(m.name) },
  { label: 'Paytm', find: (m) => m.kind === 'upi' && /paytm/i.test(m.name) },
  { label: 'Cash', find: (m) => m.kind === 'cash' },
  {
    label: 'Card',
    find: (m, account) => (account === 'credit_card' ? m.kind === 'credit_card' : m.kind === 'debit_card'),
  },
];

/**
 * Payment method as quick chips (GPay · Paytm · Cash · Card · More), built from the enabled
 * methods that fit the chosen account; chips that do not fit are hidden. "More" opens every
 * fitting method. The stored value is the method's id, exactly as with the old picker.
 */
export function PaymentMethodChips({
  methods,
  accountKind,
  value,
  onChange,
  error,
}: {
  /** Methods that may be chosen now (enabled and fitting the account). */
  methods: readonly ChipMethod[];
  accountKind: AccountKind | null;
  value: number | null;
  onChange: (id: number) => void;
  error?: string | undefined;
}) {
  const labelId = useId();
  const infoId = useId();
  const messageId = useId();
  const [infoOpen, setInfoOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const quick = QUICK.flatMap((q) => {
    const method = methods.find((m) => q.find(m, accountKind));
    return method ? [{ label: q.label, method }] : [];
  });
  const selected = methods.find((m) => m.id === value);
  // A method chosen from More (or saved earlier) shows as its own chip, so the choice is visible.
  const extra = selected && !quick.some((q) => q.method.id === selected.id) ? selected : null;

  const chip = (active: boolean) =>
    cn(
      'inline-flex min-h-[var(--control-h-compact)] shrink-0 items-center rounded-pill px-4 text-sm font-medium',
      'transition-colors duration-[var(--dur-short)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
      active
        ? 'bg-accent-tint text-accent-text ring-1 ring-accent-text'
        : 'bg-paper-3 text-ink-2 hover:bg-rule',
    );

  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1">
        <span id={labelId} className="text-sm font-medium text-ink-2">
          Payment method
          <span className="ml-0.5 text-error" aria-hidden="true">
            *
          </span>
        </span>
        <button
          type="button"
          aria-label="About payment methods"
          aria-expanded={infoOpen}
          aria-controls={infoId}
          onClick={() => {
            setInfoOpen((v) => !v);
          }}
          className="grid size-8 place-items-center rounded-pill text-muted hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Info className="size-4" aria-hidden="true" />
        </button>
      </div>
      {infoOpen ? (
        <p id={infoId} role="region" aria-label="About payment methods" className="text-sm text-muted">
          UPI and cards change the account chosen above; they never hold a balance of their own.
        </p>
      ) : null}
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={messageId}
        aria-invalid={error ? true : undefined}
        className="flex flex-wrap gap-2"
      >
        {quick.map(({ label, method }) => (
          <button
            key={method.id}
            type="button"
            role="radio"
            aria-checked={value === method.id}
            title={method.name}
            onClick={() => {
              onChange(method.id);
            }}
            className={chip(value === method.id)}
          >
            {label}
          </button>
        ))}
        {extra ? (
          <button type="button" role="radio" aria-checked className={chip(true)}>
            {extra.name}
          </button>
        ) : null}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setMoreOpen(true);
          }}
          className={chip(false)}
        >
          More
        </button>
      </div>
      <p id={messageId} className={cn('min-h-[1lh] text-sm', error ? 'text-error' : 'text-muted')}>
        {error}
      </p>
      <BottomSheet
        open={moreOpen}
        title="Payment method"
        onClose={() => {
          setMoreOpen(false);
        }}
      >
        <ul className="divide-y divide-rule">
          {methods.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={value === m.id}
                onClick={() => {
                  onChange(m.id);
                  setMoreOpen(false);
                }}
                className={cn(
                  'flex min-h-[var(--row-1)] w-full flex-col items-start justify-center rounded-inner px-2 text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus',
                  value === m.id && 'font-semibold text-accent-text',
                )}
              >
                <span>{m.name}</span>
                {m.detail ? <span className="text-sm text-muted">{m.detail}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </div>
  );
}
