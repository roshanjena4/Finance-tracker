import type { AmountKind } from '@/components/common/AmountText';
import type { AccountWithBalance } from '@/services/account-service';
import type { TransactionRecord } from '@/services/transaction-service';

export const TYPE_LABEL: Record<TransactionRecord['type'], string> = {
  income: 'Income',
  expense: 'Expense',
  transfer: 'Transfer',
  refund: 'Refund',
  shared_expense: 'Shared expense',
};

export function amountKindFor(type: TransactionRecord['type']): AmountKind {
  if (type === 'income' || type === 'refund') return 'income';
  if (type === 'transfer') return 'transfer';
  return 'expense';
}

export function transactionTitle(t: TransactionRecord): string {
  if (t.type === 'transfer') return `To ${t.toAccountName ?? 'account'}`;
  return t.merchant ?? t.description ?? t.categoryName ?? TYPE_LABEL[t.type];
}

export const ACCOUNT_TYPE_LABEL: Record<AccountWithBalance['accountType'], string> = {
  savings: 'Savings account',
  current: 'Current account',
  salary: 'Salary account',
  other: 'Bank account',
  cash: 'Cash',
};
