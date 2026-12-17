import { CreditCard, Landmark, Wallet } from 'lucide-react';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { AccountRow } from '@/components/finance/AccountRow';

export type AccountsKind = 'bank' | 'cash' | 'credit_card';

const NOUN = {
  bank: { many: 'bank accounts', total: 'Total in bank accounts', icon: Landmark },
  cash: { many: 'cash accounts', total: 'Total in cash', icon: Wallet },
  credit_card: { many: 'credit cards', total: 'Total owed on cards', icon: CreditCard },
} as const;

/**
 * Wealth › Bank, Cash or Cards: the total, then each account. New accounts come from the single
 * Add button, so there are no inline "Add" links.
 */
export function AccountsPanel({ kind }: { kind: AccountsKind }) {
  const noun = NOUN[kind];
  const accounts = useLoad((s) => s.accounts.list(), []);

  if (accounts.status === 'loading') return <SkeletonRows count={3} label="Loading accounts" />;
  if (accounts.status === 'error')
    return (
      <ErrorState
        title="Accounts could not load"
        message="Your data is safe. Try again."
        onRetry={accounts.retry}
      />
    );

  const ofKind = accounts.data.filter((a) => a.kind === kind);
  const active = ofKind.filter((a) => a.isActive);
  const archived = ofKind.filter((a) => !a.isActive);
  const total = active.reduce((sum, a) => sum + a.balance, 0);

  if (ofKind.length === 0)
    return (
      <EmptyState icon={<noun.icon />} title={`No ${noun.many} yet`}>
        <p>
          {kind === 'credit_card'
            ? 'Tap + to add a card with its limit and billing days, to track what you owe and when it is due.'
            : 'Tap + to add an account with its current balance and start recording transactions.'}
        </p>
      </EmptyState>
    );

  return (
    <div className="grid gap-3">
      {active.length > 0 ? (
        <div className="grid gap-1 rounded-card bg-paper-2 p-4 shadow-raised">
          <span className="text-sm text-muted">{noun.total}</span>
          <AmountText value={total} kind={kind === 'credit_card' ? 'owed' : 'balance'} size="headline" />
        </div>
      ) : null}
      <ul className="grid gap-2">
        {active.map((a) => (
          <li key={a.id}>
            <AccountRow account={a} />
          </li>
        ))}
      </ul>
      {archived.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
            Archived ({archived.length})
          </summary>
          <ul className="grid gap-2">
            {archived.map((a) => (
              <li key={a.id}>
                <AccountRow account={a} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
