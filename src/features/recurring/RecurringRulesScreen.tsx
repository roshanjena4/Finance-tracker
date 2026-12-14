import { ChevronRight, Plus, Repeat } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { RECURRING_TYPE_LABEL, ruleAmountKind, ruleMeta } from './labels';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Settings › Recurring rules (MASTER_REQUIREMENTS §13). */
export function RecurringRulesScreen() {
  const rules = useLoad((s) => s.recurring.list(), []);
  if (rules.status === 'loading') return <SkeletonRows count={3} label="Loading recurring rules" />;
  if (rules.status === 'error')
    return (
      <ErrorState
        title="Rules could not load"
        message="Your data is safe. Try again."
        onRetry={rules.retry}
      />
    );
  if (rules.data.length === 0)
    return (
      <EmptyState
        icon={<Repeat />}
        title="No recurring rules yet"
        action={
          <Link to="/settings/recurring/new" className={linkButton}>
            <Plus className="size-4" aria-hidden="true" />
            Add a recurring rule
          </Link>
        }
      >
        <p>
          For salary, rent, bills and recharges. On each due date an entry waits for you to confirm, edit or
          skip.
        </p>
      </EmptyState>
    );
  return (
    <div className="grid gap-3 pb-8">
      <ul className="divide-y divide-rule">
        {rules.data.map((rule) => (
          <li key={rule.id}>
            <Link
              to={`/settings/recurring/${String(rule.id)}`}
              className="-mx-2 grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-inner px-2 py-2 transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <span className={rule.isEnabled ? 'min-w-0' : 'min-w-0 opacity-70'}>
                <span className="block truncate font-medium">{rule.name}</span>
                <span className="block truncate text-sm text-muted">
                  {RECURRING_TYPE_LABEL[rule.type]}, {ruleMeta(rule)}
                </span>
              </span>
              <AmountText value={rule.amount} kind={ruleAmountKind(rule)} />
              <ChevronRight className="size-5 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/settings/recurring/new" className={`${linkButton} justify-self-start`}>
        <Plus className="size-4" aria-hidden="true" />
        Add recurring rule
      </Link>
    </div>
  );
}
