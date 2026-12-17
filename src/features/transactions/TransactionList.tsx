import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { cardClass } from '@/components/common/Surface';
import { TransactionRow } from '@/components/finance/TransactionRow';
import { monthName, monthRange, type BudgetMonth } from '@/domain/budgets/budget';
import type { PeriodSummary } from '@/services/report-service';
import type { TransactionFilter, TransactionRecord } from '@/services/transaction-service';
import { PAGE_SIZE } from '@/services/transaction-service';
import { dayHeading } from '@/utils/dates';

interface Group {
  month: BudgetMonth;
  days: [string, TransactionRecord[]][];
}

/** Rows (newest or oldest first) grouped by month, then by day. */
function groupByMonthAndDay(rows: readonly TransactionRecord[]): Group[] {
  const groups: Group[] = [];
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    let group = groups.at(-1);
    if (group?.month !== month) {
      group = { month, days: [] };
      groups.push(group);
    }
    const day = group.days.at(-1);
    if (day?.[0] === row.date) day[1].push(row);
    else group.days.push([row.date, [row]]);
  }
  return groups;
}

/** A month's income and spending, as the reports count them (your share, less refunds). */
function MonthCard({ month, summary }: { month: BudgetMonth; summary: PeriodSummary | undefined }) {
  return (
    <div className={`${cardClass} flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3`}>
      <h3 className="font-display text-md">{monthName(month)}</h3>
      {summary ? (
        <span className="flex flex-wrap items-baseline gap-x-3 text-sm text-ink-2">
          <span>
            In <AmountText value={summary.income} kind="income" />
          </span>
          <span>
            Out <AmountText value={summary.expenses} kind="expense" />
          </span>
        </span>
      ) : null}
    </div>
  );
}

/**
 * Transactions in day cards (or one flat card when sorted by amount), loaded a page at a time.
 * With `monthTotals`, each month starts with its In and Out totals; only for the unfiltered list,
 * where those totals describe exactly what is listed.
 */
export function TransactionList({
  filter,
  emptyTitle,
  emptyText,
  monthTotals = false,
  embedded = false,
}: {
  filter: TransactionFilter;
  emptyTitle: string;
  emptyText: string;
  monthTotals?: boolean;
  /** Inside a card already (account and card pages): plain day headings, no card per day. */
  embedded?: boolean;
}) {
  const dayClass = embedded ? 'pt-2' : `${cardClass} px-4 pt-3 pb-1`;
  const flatClass = embedded ? 'divide-y divide-rule' : `${cardClass} divide-y divide-rule px-4`;
  const [pages, setPages] = useState(1);
  const key = JSON.stringify(filter);
  const result = useLoad(
    async (s) => {
      const all: TransactionRecord[] = [];
      let more = true;
      for (let page = 0; page < pages; page += 1) {
        const rows = await s.transactions.list(filter, page);
        all.push(...rows);
        if (rows.length < PAGE_SIZE) {
          more = false;
          break;
        }
      }
      const summaries = new Map<string, PeriodSummary>();
      if (monthTotals) {
        for (const month of new Set(all.map((r) => r.date.slice(0, 7)))) {
          const { from, to } = monthRange(month);
          summaries.set(month, await s.reports.summary(from, to));
        }
      }
      return { rows: all, more, summaries };
    },
    [key, pages, monthTotals],
  );

  if (result.status === 'loading') return <SkeletonRows count={5} label="Loading transactions" />;
  if (result.status === 'error') {
    return (
      <ErrorState
        title="Transactions could not load"
        message="Your data is safe. Try again."
        onRetry={result.retry}
      />
    );
  }
  if (result.data.rows.length === 0) {
    return (
      <EmptyState icon={<ReceiptText />} title={emptyTitle}>
        <p>{emptyText}</p>
      </EmptyState>
    );
  }
  const byAmount = filter.sort === 'largest' || filter.sort === 'smallest';
  return (
    <div className="grid gap-3">
      {byAmount ? (
        <ul aria-label="Transactions by amount" className={flatClass}>
          {result.data.rows.map((row) => (
            <li key={row.id}>
              <TransactionRow transaction={row} showDate />
            </li>
          ))}
        </ul>
      ) : (
        groupByMonthAndDay(result.data.rows).map((group) => (
          <div key={group.month} className="grid gap-3">
            {monthTotals ? (
              <MonthCard month={group.month} summary={result.data.summaries.get(group.month)} />
            ) : null}
            {group.days.map(([date, rows]) => (
              <section key={date} aria-label={dayHeading(date)} className={dayClass}>
                <h3 className="font-body text-sm font-medium tracking-normal text-ink-2">
                  {dayHeading(date)}
                </h3>
                <ul className="divide-y divide-rule">
                  {rows.map((row) => (
                    <li key={row.id}>
                      <TransactionRow transaction={row} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ))
      )}
      {result.data.more ? (
        <Button
          variant="secondary"
          className="justify-self-center"
          onClick={() => {
            setPages((p) => p + 1);
          }}
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}
