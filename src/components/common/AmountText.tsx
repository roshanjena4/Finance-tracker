import { toAmountParts, speakINR, type Paise, type SignDisplay } from '@/domain/money/money';
import { cn } from '@/utils/cn';

/**
 * What the amount means. For income, expense, transfer, investment and owed, `value` is the
 * magnitude and the kind decides the sign; for `balance`, the sign comes from the value itself.
 */
export type AmountKind = 'income' | 'expense' | 'transfer' | 'investment' | 'owed' | 'balance' | 'pending';
export type AmountSize = 'row' | 'stat' | 'headline' | 'figure' | 'hero' | 'entry';

const kindClass: Record<AmountKind, string> = {
  income: 'text-income',
  expense: 'text-expense',
  transfer: 'text-transfer font-normal',
  investment: 'text-investment',
  owed: 'text-owed-text',
  balance: 'text-ink',
  pending: 'text-muted',
};

const sizeClass: Record<AmountSize, string> = {
  row: 'text-base font-medium',
  /** Figures in dashboard cards: between a row and a headline, so two cards fit side by side. */
  stat: 'font-display text-md font-[var(--display-weight)] tracking-[var(--tracking-display)]',
  headline: 'font-display text-xl font-[var(--display-weight)] tracking-[var(--tracking-display)]',
  figure: 'font-display text-figure font-[var(--display-weight)] tracking-[var(--tracking-display)]',
  /** The figure size, scaled down on narrow phones so a crore-sized amount still fits. */
  hero: 'font-display text-[length:min(var(--text-figure),9vw)] font-[var(--display-weight)] tracking-[var(--tracking-display)]',
  entry: 'font-display text-entry font-[var(--display-weight)] tracking-[var(--tracking-display)]',
};

/** The sign that is read out: always present, so meaning never depends on colour for screen readers. */
function signFor(kind: AmountKind): SignDisplay {
  if (kind === 'income' || kind === 'expense') return 'always';
  if (kind === 'balance') return 'negative';
  return 'never';
}

export interface AmountTextProps {
  value: Paise;
  kind?: AmountKind;
  size?: AmountSize;
  className?: string;
}

export function AmountText({ value, kind = 'balance', size = 'row', className }: AmountTextProps) {
  const magnitudeKinds: AmountKind[] = ['income', 'expense', 'transfer', 'investment', 'owed', 'pending'];
  let signed = value;
  if (magnitudeKinds.includes(kind)) signed = Math.abs(value);
  if (kind === 'expense') signed = -Math.abs(value);
  // Income (green) and expenses (red) are shown without + or −; colour and the row's icon carry
  // the direction on screen, and the spoken text keeps "plus" / "minus".
  const parts = toAmountParts(signed, kind === 'expense' || kind === 'income' ? 'never' : signFor(kind));
  const paiseScaled = size === 'figure' || size === 'hero' || size === 'headline';

  return (
    <span className={cn('num whitespace-nowrap', sizeClass[size], kindClass[kind], className)}>
      <span className="sr-only">{speakINR(signed, signFor(kind))}</span>
      <span aria-hidden="true">
        {parts.sign}₹{parts.rupees}
        <span className={cn(kind === 'income' ? 'opacity-80' : 'text-muted', paiseScaled && 'text-[0.6em]')}>
          .{parts.paise}
        </span>
      </span>
    </span>
  );
}
