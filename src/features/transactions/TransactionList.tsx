import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { useLoad } from '@/app/data/use-load';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { TransactionRow } from '@/components/finance/TransactionRow';
import type { TransactionFilter, TransactionRecord } from '@/services/transaction-service';
import { PAGE_SIZE } from '@/services/transaction-service';
import { dayHeading } from '@/utils/dates';

function groupByDate(rows: readonly TransactionRecord[]): [string, TransactionRecord[]][] {
  const groups = new Map<string, TransactionRecord[]>();
  for (const row of rows) groups.set(row.date, [...(groups.get(row.date) ?? []), row]);
  return [...groups.entries()];
}

/** Transactions grouped by day (or a flat list when sorted by amount), loaded a page at a time. */
export function TransactionList({
  filter,
  emptyTitle,
  emptyText,
}: {
  filter: TransactionFilter;
  emptyTitle: string;
  emptyText: string;
}) {
  const [pages, setPages] = useState(1);
  const key = JSON.stringify(filter);
  const result = useLoad(
    async (s) => {
      const all: TransactionRecord[] = [];
      for (let page = 0; page < pages; page += 1) {
        const rows = await s.transactions.list(filter, page);
        all.push(...rows);
        if (rows.length < PAGE_SIZE) return { rows: all, more: false };
      }
      return { rows: all, more: true };
    },
    [key, pages],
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
  return (
    <div className="grid gap-4">
      {filter.sort === 'largest' || filter.sort === 'smallest' ? (
        <ul aria-label="Transactions by amount">
          {result.data.rows.map((row) => (
            <li key={row.id}>
              <TransactionRow transaction={row} showDate />
            </li>
          ))}
        </ul>
      ) : null}
      {(filter.sort === 'largest' || filter.sort === 'smallest' ? [] : groupByDate(result.data.rows)).map(
        ([date, rows]) => (
          <section key={date} aria-label={dayHeading(date)}>
            <h3 className="sticky top-[calc(var(--topbar-h)+env(safe-area-inset-top,0px))] z-[var(--z-raised)] bg-paper py-1 font-body text-sm font-medium tracking-normal text-muted">
              {dayHeading(date)}
            </h3>
            <ul>
              {rows.map((row) => (
                <li key={row.id}>
                  <TransactionRow transaction={row} />
                </li>
              ))}
            </ul>
          </section>
        ),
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
