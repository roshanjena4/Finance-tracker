import {
  ChartColumn,
  ChevronRight,
  Download,
  FileText,
  GitCompare,
  LineChart,
  PiggyBank,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';

const LINKS: readonly { to: string; label: string; detail: string; icon: LucideIcon }[] = [
  {
    to: '/reports/month',
    label: 'Monthly report',
    detail: 'Income, spending, savings, balances and more for a month',
    icon: FileText,
  },
  {
    to: '/reports/analytics',
    label: 'Analytics',
    detail: 'Trends, categories, accounts and payment methods',
    icon: ChartColumn,
  },
  {
    to: '/reports/compare',
    label: 'Compare months',
    detail: 'Two months side by side, in detail',
    icon: GitCompare,
  },
  {
    to: '/reports/net-worth',
    label: 'Net worth history',
    detail: 'Assets, liabilities and net worth by month',
    icon: LineChart,
  },
  {
    to: '/reports/budgets',
    label: 'Budgets',
    detail: 'Monthly and category budgets, and history',
    icon: PiggyBank,
  },
  {
    to: '/reports/export',
    label: 'Export',
    detail: 'PDF and Excel reports, CSV of transactions',
    icon: Download,
  },
];

/** Reports home (MASTER_REQUIREMENTS §15). */
export function ReportsScreen() {
  return (
    <ul className="divide-y divide-rule">
      {LINKS.map(({ to, label, detail, icon: Icon }) => (
        <li key={to}>
          <Link
            to={to}
            className="-mx-2 grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{label}</span>
              <span className="block truncate text-sm text-muted">{detail}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
