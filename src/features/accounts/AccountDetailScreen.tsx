import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { ACCOUNT_TYPE_LABEL } from '@/components/finance/labels';
import { formatINR } from '@/domain/money/money';
import { TransactionList } from '@/features/transactions/TransactionList';
import { formatDate } from '@/utils/dates';

function masked(identifier: string): string {
  return identifier.length <= 4 ? identifier : `•••• ${identifier.slice(-4)}`;
}

export function AccountDetailScreen() {
  const { id } = useParams();
  const accountId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const account = useLoad((s) => s.accounts.get(accountId), [accountId]);
  const blocked = useLoad(async (s) => (await s.ipos.blockedByAccount()).get(accountId) ?? 0, [accountId]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);

  if (account.status === 'loading') return <SkeletonRows count={4} label="Loading the account" />;
  if (account.status === 'error')
    return (
      <ErrorState
        title="This account could not load"
        message="Your data is safe. Try again."
        onRetry={account.retry}
      />
    );
  if (!account.data) return <ErrorState title="This account no longer exists" message="" />;
  const a = account.data;

  const rows: [string, string][] = [['Type', ACCOUNT_TYPE_LABEL[a.accountType]]];
  if (a.bankName) rows.unshift(['Bank', a.bankName]);
  rows.push(['Opening balance', `${formatINR(a.openingBalance)} on ${formatDate(a.openingDate)}`]);

  return (
    <div className="grid gap-6 pb-8">
      <header className="grid gap-1 pt-2">
        <p className="text-sm text-muted">Balance</p>
        <AmountText value={a.balance} size="figure" />
        {blocked.status === 'ready' && blocked.data > 0 ? (
          <p className="text-sm text-owed">
            {formatINR(blocked.data)} of it is blocked for an IPO and can’t be spent.
          </p>
        ) : null}
        {!a.isActive ? <Badge tone="neutral">Archived</Badge> : null}
      </header>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <dl className="divide-y divide-rule">
        {rows.map(([term, value]) => (
          <div key={term} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
            <dt className="text-ink-2">{term}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
        {a.identifier ? (
          <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
            <dt className="text-ink-2">Account number</dt>
            <dd className="flex items-center gap-2">
              <span className="num">{revealed ? a.identifier : masked(a.identifier)}</span>
              <Button
                variant="text"
                size="compact"
                onClick={() => {
                  setRevealed((r) => !r);
                }}
              >
                {revealed ? 'Hide' : 'Show'}
              </Button>
            </dd>
          </div>
        ) : null}
      </dl>
      {a.notes ? <p className="whitespace-pre-wrap text-ink-2">{a.notes}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Link
          to={`/accounts/${String(a.id)}/edit`}
          className="inline-flex min-h-[var(--control-h-compact)] items-center gap-2 rounded-pill bg-paper-3 px-4 text-sm font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Pencil className="size-4" aria-hidden="true" />
          Edit
        </Link>
        <Button
          variant="secondary"
          size="compact"
          icon={
            a.isActive ? (
              <Archive className="size-4" aria-hidden="true" />
            ) : (
              <ArchiveRestore className="size-4" aria-hidden="true" />
            )
          }
          onClick={() => {
            setConfirm(true);
          }}
        >
          {a.isActive ? 'Archive' : 'Restore'}
        </Button>
      </div>
      <section aria-labelledby="history-heading" className="grid gap-2">
        <h2 id="history-heading" className="text-md">
          History
        </h2>
        <TransactionList
          filter={{ accountId: a.id }}
          emptyTitle="No transactions yet"
          emptyText="Transactions on this account appear here."
        />
      </section>
      <ConfirmDialog
        open={confirm}
        title={a.isActive ? 'Archive this account?' : 'Restore this account?'}
        confirmLabel={a.isActive ? 'Archive account' : 'Restore account'}
        busy={busy}
        onCancel={() => {
          setConfirm(false);
        }}
        onConfirm={() => {
          setBusy(true);
          services.accounts
            .setActive(a.id, !a.isActive)
            .then(() => {
              changed();
              showSnackbar({ text: a.isActive ? 'Account archived' : 'Account restored' });
            })
            .catch(() => {
              setError('The account could not be changed. Try again.');
            })
            .finally(() => {
              setBusy(false);
              setConfirm(false);
            });
        }}
      >
        {a.isActive
          ? `Its balance of ${formatINR(a.balance)} and its history stay. It can't be used for new transactions until you restore it.`
          : 'It can be used for new transactions again.'}
      </ConfirmDialog>
    </div>
  );
}
