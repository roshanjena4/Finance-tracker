import { ChartColumn, ChevronRight, PiggyBank } from 'lucide-react';
import { Link } from 'react-router';
import { NotBuiltYet } from '@/components/common/NotBuiltYet';

/** Reports home. Budgets are built (Phase 7); analytics and exports arrive in Phase 8. */
export function ReportsScreen() {
  return (
    <div className="grid gap-4">
      <ul className="divide-y divide-rule">
        <li>
          <Link
            to="/reports/budgets"
            className="-mx-2 grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
              <PiggyBank className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">Budgets</span>
              <span className="block truncate text-sm text-muted">
                Monthly and category budgets, and history
              </span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </li>
      </ul>
      <NotBuiltYet icon={<ChartColumn />} what="Analytics, monthly reports and exports" phase="Phase 8" />
    </div>
  );
}
