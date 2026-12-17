import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';
import { MeterBar } from '@/components/common/Surface';
import type { TopSpending } from '@/services/report-service';
import { CategoryGlyph } from './CategoryGlyph';

/**
 * Highest-spending categories as horizontal bars, largest first. A bar's length is the category's
 * share of the period's spending (the same figure as its percent), drawn in the spending red
 * (owner's decision, December 2026: colour carries meaning); the icon keeps the category's colour.
 * Each row opens the category's transactions for the period.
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
      {items.map((c) => (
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
                <MeterBar percent={c.percent} tone="expense" className="min-w-0 flex-1" />
                <span className="num w-10 text-right text-sm text-muted">{c.percent}%</span>
              </span>
            </span>
            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
