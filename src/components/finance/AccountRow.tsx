import { CreditCard, Landmark, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { AmountText } from '@/components/common/AmountText';
import { formatINR } from '@/domain/money/money';
import type { AccountWithBalance } from '@/services/account-service';
import { cn } from '@/utils/cn';
import { ACCOUNT_TYPE_LABEL } from './labels';

/** A subtle icon per kind of account, tinted with the colour its money means. */
const KIND_ICON: Record<AccountWithBalance['kind'], { icon: LucideIcon; tone: string }> = {
  bank: { icon: Landmark, tone: '--color-accent-text' },
  cash: { icon: Wallet, tone: '--color-income' },
  credit_card: { icon: CreditCard, tone: '--color-owed-text' },
};

/** One account or card as its own card: icon, name, details, balance (a card shows what is owed). */
export function AccountRow({ account }: { account: AccountWithBalance }) {
  const card = account.kind === 'credit_card';
  const available = account.creditLimit !== null ? account.creditLimit - account.balance : 0;
  const meta = card
    ? `${account.bankName ?? ''} · ${formatINR(available)} available`
    : account.kind === 'bank'
      ? `${account.bankName ?? ''} · ${ACCOUNT_TYPE_LABEL[account.accountType]}`
      : 'Cash';
  const { icon: Icon, tone } = KIND_ICON[account.kind];
  return (
    <Link
      to={card ? `/cards/${String(account.id)}` : `/accounts/${String(account.id)}`}
      className={cn(
        'grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-card bg-paper-2 px-4 py-3 shadow-raised',
        'transition-colors duration-[var(--dur-short)] hover:bg-paper-3',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        !account.isActive && 'opacity-70',
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-10 place-items-center rounded-pill"
        style={{
          color: `var(${tone})`,
          background: `color-mix(in oklab, var(${tone}) 14%, var(--color-paper-2))`,
        }}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{account.name}</span>
        <span className="block truncate text-sm text-muted">
          {account.isActive ? meta : `Archived · ${meta}`}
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
