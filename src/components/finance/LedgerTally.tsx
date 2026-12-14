import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';

/**
 * The signature (UI_DESIGN_GUIDELINES §2): Assets − Liabilities = Net worth as ruled rows with
 * right-aligned figures. Each row opens the records behind it.
 */
export function LedgerTally({
  assets,
  liabilities,
  netWorth,
  links,
}: {
  assets: number;
  liabilities: number;
  netWorth: number;
  links: { assets: string; liabilities: string; netWorth: string };
}) {
  const row =
    '-mx-2 grid min-h-[var(--row-1)] grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';
  return (
    <section aria-label="Net worth" className="grid">
      <Link to={links.assets} className={row}>
        <span aria-hidden="true" className="text-muted" />
        <span className="text-ink-2">Assets</span>
        <AmountText value={assets} />
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>
      <Link to={links.liabilities} className={`${row} border-b border-rule`}>
        <span aria-hidden="true" className="text-center text-muted">
          −
        </span>
        <span className="text-ink-2">Liabilities</span>
        <AmountText value={liabilities} />
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>
      <Link to={links.netWorth} className={`${row} min-h-[var(--row-2)] py-2`}>
        <span aria-hidden="true" className="text-center text-muted">
          =
        </span>
        <span className="font-medium">Net worth</span>
        <AmountText value={netWorth} size="figure" />
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>
    </section>
  );
}
