import { formatINRInline as formatINR } from '@/domain/money/money';
import type { BudgetStatus } from '@/domain/budgets/budget';
import { cn } from '@/utils/cn';

const FILL = { ok: 'bg-accent', warning: 'bg-owed', exceeded: 'bg-error' } as const;

/**
 * Spending against a budget (UI_DESIGN_GUIDELINES §16): periwinkle, apricot from the warning
 * level, error when exceeded. The text always says how much is left or over, so the colour is
 * never the only signal.
 */
export function BudgetMeter({ status, label }: { status: BudgetStatus; label: string }) {
  const fraction = status.budget > 0 ? Math.min(1, Math.max(0, status.spent) / status.budget) : 0;
  const over = status.remaining < 0;
  return (
    <div className="grid gap-1.5">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(status.percent, 100)}
        aria-valuetext={`${String(status.percent)}% used`}
        className="h-2 overflow-hidden rounded-pill bg-paper-3"
      >
        <div
          className={cn('h-full w-full origin-left rounded-pill', FILL[status.level])}
          style={{ transform: `scaleX(${String(fraction)})` }}
        />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span
          className={cn(
            over ? 'font-medium text-error' : status.level === 'warning' ? 'text-owed-text' : 'text-ink-2',
          )}
        >
          {over ? `Over by ${formatINR(-status.remaining)}` : `${formatINR(status.remaining)} left`}
        </span>
        <span className="tabular-nums text-muted">
          {formatINR(Math.max(0, status.spent))} of {formatINR(status.budget)}, {status.percent}%
        </span>
      </div>
    </div>
  );
}
