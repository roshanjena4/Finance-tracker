import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, monthName } from '@/domain/budgets/budget';
import { IconButton } from './IconButton';

/** Previous / next month with the month named between (reports and budgets). */
export function MonthSwitcher({
  month,
  onChange,
  latest,
}: {
  month: string;
  onChange: (month: string) => void;
  /** The last month that can be shown, if any. */
  latest?: string;
}) {
  const next = addMonths(month, 1);
  return (
    <div className="flex items-center justify-between gap-2">
      <IconButton
        label={`Previous month, ${monthName(addMonths(month, -1))}`}
        onClick={() => {
          onChange(addMonths(month, -1));
        }}
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </IconButton>
      <h2 className="text-md" aria-live="polite">
        {monthName(month)}
      </h2>
      <IconButton
        label={`Next month, ${monthName(next)}`}
        disabled={latest !== undefined && next > latest}
        onClick={() => {
          onChange(next);
        }}
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
