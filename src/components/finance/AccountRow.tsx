import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';
import { formatINR } from '@/domain/money/money';
import type { AccountWithBalance } from '@/services/account-service';
import { cn } from '@/utils/cn';
import { ACCOUNT_TYPE_LABEL } from './labels';

export function AccountRow({ account }: { account: AccountWithBalance }) {
  const card = account.kind === 'credit_card';
  const available = account.creditLimit !== null ? account.creditLimit - account.balance : 0;
  const meta = card
    ? `${account.bankName ?? ''}, ${formatINR(available)} available`
    : account.kind === 'bank'
      ? `${account.bankName ?? ''}, ${ACCOUNT_TYPE_LABEL[account.accountType]}`
      : 'Cash';
  return (
    <Link
      to={card ? `/cards/${String(account.id)}` : `/accounts/${String(account.id)}`}
      className={cn(
        '-mx-2 grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 py-2',
        'transition-colors duration-[var(--dur-short)] hover:bg-paper-3',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
        !account.isActive && 'opacity-70',
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-10 place-items-center rounded-pill bg-paper-3 font-semibold text-ink-2"
      >
        {account.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{account.name}</span>
        <span className="block truncate text-sm text-muted">
          {account.isActive ? meta : `Archived, ${meta}`}
        </span>
      </span>
      {card ? (
        <span className="grid justify-items-end">
          <AmountText value={account.balance} kind="owed" />
          <span className="text-xs text-muted">owed</span>
        </span>
      ) : (
        <AmountText value={account.balance} kind="balance" />
      )}
    </Link>
  );
}
