import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Card, cardClass } from '@/components/common/Surface';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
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
  const navigate = useNavigate();

  // The header names the account; Edit and Archive live under its ⋮ menu.
  const a0 = account.status === 'ready' ? account.data : null;
  const menu = useMemo<HeaderMenuItem[] | undefined>(
    () =>
      a0
        ? [
            {
              label: 'Edit',
              onSelect: () => {
                void navigate(`/accounts/${String(a0.id)}/edit`);
              },
            },
            {
              label: a0.isActive ? 'Archive' : 'Restore',
              onSelect: () => {
                setConfirm(true);
              },
            },
          ]
        : undefined,
    [a0, navigate],
  );
  useScreenHeader({ title: a0?.name, menu });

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

  return (
    <div className="grid gap-6 pb-8">
      <section aria-label="Balance" className={`${cardClass} grid gap-2 p-4`}>
        <p className="text-sm text-muted">Current balance</p>
        <AmountText value={a.balance} size="hero" />
        {blocked.status === 'ready' && blocked.data > 0 ? (
          <p className="text-sm text-owed-text">
            {formatINR(blocked.data)} of it is blocked for an IPO and can’t be spent.
          </p>
        ) : null}
        {!a.isActive ? (
          <span>
            <Badge tone="neutral">Archived</Badge>
          </span>
        ) : null}
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-rule pt-2 text-sm text-ink-2">
          <span>Opening balance</span>
          <span className="num">
            {formatINR(a.openingBalance)} · {formatDate(a.openingDate)}
          </span>
        </p>
      </section>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <dl className={`${cardClass} divide-y divide-rule px-4`}>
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
      <Card title="History">
        <TransactionList
          embedded
          filter={{ accountId: a.id }}
          emptyTitle="No transactions yet"
          emptyText="Transactions on this account appear here."
        />
      </Card>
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
