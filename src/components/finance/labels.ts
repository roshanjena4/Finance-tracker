import type { AmountKind } from '@/components/common/AmountText';
import type { ChargeKind } from '@/domain/transactions/types';
import type { AccountWithBalance } from '@/services/account-service';
import type { TransactionRecord } from '@/services/transaction-service';

export const TYPE_LABEL: Record<TransactionRecord['type'], string> = {
  income: 'Income',
  expense: 'Expense',
  transfer: 'Transfer',
  refund: 'Refund',
  shared_expense: 'Shared expense',
  card_payment: 'Card payment',
  card_charge: 'Card charge',
  cashback: 'Cashback',
};

export function amountKindFor(type: TransactionRecord['type']): AmountKind {
  if (type === 'income' || type === 'refund' || type === 'cashback') return 'income';
  if (type === 'transfer' || type === 'card_payment') return 'transfer';
  return 'expense';
}

export function transactionTitle(t: TransactionRecord): string {
  if (t.type === 'transfer') return `To ${t.toAccountName ?? 'account'}`;
  if (t.type === 'card_payment') return `Paid ${t.toAccountName ?? 'card'}`;
  if (t.type === 'card_charge' && t.chargeKind) return t.description ?? CHARGE_LABEL[t.chargeKind];
  return t.merchant ?? t.description ?? t.categoryName ?? TYPE_LABEL[t.type];
}

export const ACCOUNT_TYPE_LABEL: Record<AccountWithBalance['accountType'], string> = {
  savings: 'Savings account',
  current: 'Current account',
  salary: 'Salary account',
  other: 'Bank account',
  cash: 'Cash',
  credit_card: 'Credit card',
};

export const CHARGE_LABEL: Record<ChargeKind, string> = {
  annual_fee: 'Annual fee',
  interest: 'Interest',
  late_fee: 'Late payment fee',
  gst: 'GST',
  emi_interest: 'EMI interest',
  other: 'Other charge',
};

/** What deleting a transaction does to balances, in plain words, for the confirmation dialog. */
export function deleteEffect(t: TransactionRecord, money: (paise: number) => string): string {
  const amount = money(t.amount);
  const onCard = t.accountKind === 'credit_card';
  switch (t.type) {
    case 'transfer':
      return `${amount} goes back from ${t.toAccountName ?? 'the destination'} to ${t.accountName}.`;
    case 'card_payment':
      return `${t.accountName} goes back up by ${amount}, and ${t.toAccountName ?? 'the card'} owes ${amount} more again.`;
    case 'income':
    case 'refund':
    case 'cashback':
      return onCard ? `${t.accountName} owes ${amount} more.` : `${t.accountName} goes down by ${amount}.`;
    case 'expense':
    case 'shared_expense':
    case 'card_charge':
      return onCard ? `${t.accountName} owes ${amount} less.` : `${t.accountName} goes back up by ${amount}.`;
  }
}
