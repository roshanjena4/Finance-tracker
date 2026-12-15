import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';
import type { TopSpending } from '@/services/report-service';
import { CategoryGlyph } from './CategoryGlyph';

/**
 * Highest-spending categories as horizontal bars, largest first. A bar's length is the category's
 * share of the period's spending (the same figure as its percent), drawn in the category's own
 * colour; each row opens the category's transactions for the period.
 */
export function TopSpendingList({
  items,
  linkFor,
}: {
  items: TopSpending[];
  linkFor: (c: TopSpending) => string;
}) {
  return (
    <ul className="grid gap-1">
      {items.map((c, index) => {
        const tone = `var(--${c.color})`;
        return (
          <li key={c.categoryId}>
            <Link
              to={linkFor(c)}
              className="-mx-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <CategoryGlyph icon={c.icon} color={c.color} />
              <span className="grid min-w-0 gap-2">
                <span className="flex min-w-0 items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{c.name}</span>
                  <AmountText value={c.amount} kind="expense" />
                </span>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 min-w-0 flex-1 overflow-hidden rounded-pill bg-paper-3"
                  >
                    <span
                      className="block h-full origin-left rounded-pill motion-safe:animate-[grow-x_var(--dur-long)_var(--ease-out)_both]"
                      style={{
                        background: tone,
                        transform: `scaleX(${String(c.percent / 100)})`,
                        animationDelay: `${String(index * 60)}ms`,
                      }}
                    />
                  </span>
                  <span className="num w-10 text-right text-sm text-muted">{c.percent}%</span>
                </span>
              </span>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
