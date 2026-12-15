import { CreditCard, Landmark, Plus, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Tabs } from '@/components/common/Tabs';
import { AccountRow } from '@/components/finance/AccountRow';
import { AddFab } from '@/components/layout/AddFab';
import { accountsAddAction } from '@/components/layout/add-actions';
import { LoansList } from '@/features/loans/LoansList';

const KINDS = [
  { value: 'bank' as const, label: 'Bank' },
  { value: 'cash' as const, label: 'Cash' },
  { value: 'credit_card' as const, label: 'Credit cards' },
  { value: 'loan' as const, label: 'Loans' },
];

const NOUN = {
  bank: { many: 'bank accounts', one: 'bank account', total: 'Total in bank accounts', icon: Landmark },
  cash: { many: 'cash accounts', one: 'cash account', total: 'Total in cash', icon: Wallet },
  credit_card: { many: 'credit cards', one: 'credit card', total: 'Total owed on cards', icon: CreditCard },
} as const;

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Bank and cash accounts with their balances (credit cards arrive in Phase 5). */
export function AccountsScreen() {
  const [params, setParams] = useSearchParams();
  const param = params.get('kind');
  const tab = param === 'cash' || param === 'credit_card' || param === 'loan' ? param : 'bank';
  const kind = tab === 'loan' ? 'bank' : tab;
  const noun = NOUN[kind];
  const accounts = useLoad((s) => s.accounts.list(), []);

  return (
    <div className="grid gap-4 pb-20">
      <Tabs
        label="Account type"
        options={KINDS}
        value={tab}
        onChange={(next) => {
          setParams({ kind: next }, { replace: true });
        }}
      />
      {tab === 'loan' ? <LoansList /> : null}
      {tab !== 'loan' && accounts.status === 'loading' ? (
        <SkeletonRows count={3} label="Loading accounts" />
      ) : null}
      {tab !== 'loan' && accounts.status === 'error' ? (
        <ErrorState
          title="Accounts could not load"
          message="Your data is safe. Try again."
          onRetry={accounts.retry}
        />
      ) : null}
      {tab !== 'loan' && accounts.status === 'ready'
        ? (() => {
            const ofKind = accounts.data.filter((a) => a.kind === kind);
            const active = ofKind.filter((a) => a.isActive);
            const archived = ofKind.filter((a) => !a.isActive);
            const total = active.reduce((sum, a) => sum + a.balance, 0);
            return (
              <>
                {active.length > 0 ? (
                  <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3">
                    <span className="text-sm text-muted">{noun.total}</span>
                    <AmountText value={total} size="headline" />
                  </div>
                ) : null}
                {ofKind.length === 0 ? (
                  <EmptyState
                    icon={<noun.icon />}
                    title={`No ${noun.many} yet`}
                    action={
                      <Link to={`/accounts/new?kind=${kind}`} className={linkButton}>
                        <Plus className="size-4" aria-hidden="true" />
                        Add a {noun.one}
                      </Link>
                    }
                  >
                    <p>
                      {kind === 'credit_card'
                        ? 'Add a card with its limit and billing days to track what you owe and when it is due.'
                        : 'Add an account with its current balance to start recording transactions.'}
                    </p>
                  </EmptyState>
                ) : (
                  <>
                    <ul>
                      {active.map((a) => (
                        <li key={a.id}>
                          <AccountRow account={a} />
                        </li>
                      ))}
                    </ul>
                    <Link to={`/accounts/new?kind=${kind}`} className={`${linkButton} justify-self-start`}>
                      <Plus className="size-4" aria-hidden="true" />
                      Add {noun.one}
                    </Link>
                    {archived.length > 0 ? (
                      <details className="group">
                        <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
                          Archived ({archived.length})
                        </summary>
                        <ul>
                          {archived.map((a) => (
                            <li key={a.id}>
                              <AccountRow account={a} />
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </>
                )}
              </>
            );
          })()
        : null}
      <AddFab {...accountsAddAction(tab)} />
    </div>
  );
}
