import { Link } from 'react-router';
import { BottomSheet } from '@/components/common/Overlay';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import type { InvestmentType } from '@/domain/investments/types';

const ADD_TYPES: InvestmentType[] = [
  'stock',
  'mutual_fund',
  'physical_metal',
  'fixed_deposit',
  'recurring_deposit',
  'ppf',
  'epf',
  'loan_given',
  'other_asset',
];

const option =
  'flex min-h-[var(--row-1)] items-center rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus';

/** What the Investments Add button offers: every kind of holding, and an IPO application. */
export function InvestmentAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} title="What are you adding?" onClose={onClose}>
      <ul className="divide-y divide-rule">
        {ADD_TYPES.map((t) => (
          <li key={t}>
            <Link to={`/investments/new?type=${t}`} className={option}>
              {INVESTMENT_TYPE_LABEL[t]}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/investments/ipo/new" className={option}>
            IPO application
          </Link>
        </li>
      </ul>
    </BottomSheet>
  );
}
