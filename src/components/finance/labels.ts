import type { AmountKind } from '@/components/common/AmountText';
import type { InvestmentAction, InvestmentType } from '@/domain/investments/types';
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
  investment: 'Investment',
  settlement: 'Received back',
  loan: 'Loan',
};

export function amountKindFor(type: TransactionRecord['type']): AmountKind {
  if (type === 'income' || type === 'refund' || type === 'cashback') return 'income';
  if (type === 'investment') return 'investment';
  if (type === 'settlement') return 'transfer';
  if (type === 'transfer' || type === 'card_payment') return 'transfer';
  return 'expense';
}

/** Like amountKindFor, but interest paid on a loan is an expense. */
export function amountKindOf(t: Pick<TransactionRecord, 'type' | 'loanAction'>): AmountKind {
  if (t.type === 'loan') return t.loanAction === 'interest' ? 'expense' : 'transfer';
  return amountKindFor(t.type);
}

export function transactionTitle(t: TransactionRecord): string {
  if (t.type === 'transfer') return `To ${t.toAccountName ?? 'account'}`;
  if (t.type === 'card_payment') return `Paid ${t.toAccountName ?? 'card'}`;
  if (t.type === 'card_charge' && t.chargeKind) return t.description ?? CHARGE_LABEL[t.chargeKind];
  if (t.type === 'investment' && t.investmentAction)
    return `${actionLabel(t.investmentAction, t.investmentType)}: ${t.investmentName ?? 'investment'}`;
  if (t.type === 'settlement') return `Received from ${t.personName ?? 'someone'}`;
  if (t.type === 'loan') {
    const lender = t.loanLender ?? 'the lender';
    return t.loanAction === 'borrow'
      ? `Borrowed from ${lender}`
      : t.loanAction === 'repay'
        ? `Repaid ${lender}`
        : `Interest to ${lender}`;
  }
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
  const account = t.accountName ?? 'The account';
  switch (t.type) {
    case 'investment':
      return `${t.investmentName ?? 'The investment'} and ${account} go back to how they were before.`;
    case 'loan':
      return `The loan from ${t.loanLender ?? 'the lender'} and ${account} go back to how they were before.`;
    case 'settlement':
      return `${account} goes down by ${amount}, and ${t.personName ?? 'they'} owe ${amount} again.`;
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

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  stock: 'Stock',
  mutual_fund: 'Mutual fund',
  physical_metal: 'Gold or silver',
  fixed_deposit: 'Fixed deposit',
  recurring_deposit: 'Recurring deposit',
  ppf: 'PPF',
  epf: 'EPF',
  loan_given: 'Loan given',
  other_asset: 'Other asset',
};

/** The words for each action, as the person would say them for this type of investment. */
export function actionLabel(action: InvestmentAction, type: InvestmentType | null): string {
  switch (action) {
    case 'buy':
      if (type === 'loan_given') return 'Lent';
      if (type === 'recurring_deposit') return 'Instalment';
      if (type === 'ppf' || type === 'epf') return 'Contribution';
      if (type === 'stock' || type === 'mutual_fund') return 'Bought';
      return 'Paid';
    case 'opening':
      return 'Already held';
    case 'salary_contribution':
      return 'From salary';
    case 'sell':
      return 'Sold';
    case 'withdraw':
      return type === 'loan_given'
        ? 'Repaid'
        : type === 'fixed_deposit' || type === 'recurring_deposit'
          ? 'Withdrawn or matured'
          : 'Withdrawn';
    case 'interest_paid':
      return 'Interest received';
    case 'interest_credited':
      return 'Interest credited';
    case 'dividend':
      return 'Dividend';
    case 'charge':
      return 'Charges';
  }
}

/** IPO application statuses, in plain words. */
export const IPO_LABEL: Readonly<Record<string, string>> = {
  applied: 'Applied',
  amount_blocked: 'Amount blocked',
  allotted: 'Allotted',
  partially_allotted: 'Partly allotted',
  not_allotted: 'Not allotted',
  refund_pending: 'Refund pending',
  refund_received: 'Refund received',
  listed_holding: 'Listed',
};

/** The same actions as buttons and form titles: what the person is about to record. */
export function actionVerb(action: InvestmentAction, type: InvestmentType | null): string {
  switch (action) {
    case 'buy':
      if (type === 'loan_given') return 'Lend more';
      if (type === 'recurring_deposit') return 'Pay instalment';
      if (type === 'ppf' || type === 'epf') return 'Add contribution';
      return 'Buy more';
    case 'opening':
      return 'Already held';
    case 'salary_contribution':
      return 'Add salary contribution';
    case 'sell':
      return 'Sell';
    case 'withdraw':
      if (type === 'loan_given') return 'Record repayment';
      if (type === 'fixed_deposit' || type === 'recurring_deposit') return 'Withdraw or mature';
      return 'Withdraw';
    case 'interest_paid':
      return 'Record interest received';
    case 'interest_credited':
      return 'Add interest credited';
    case 'dividend':
      return 'Record dividend';
    case 'charge':
      return 'Record charges';
  }
}
