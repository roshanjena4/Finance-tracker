import type { Paise } from '@/domain/money/money';

/**
 * The ledger's convention (docs/ACCOUNTING_CONVENTIONS.md):
 * each line carries a signed amount in paise. Positive is a DEBIT, negative is a CREDIT.
 * Every posted entry sums to exactly zero.
 *
 * Debits increase assets and expenses; credits increase liabilities, equity and income.
 */
export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export type AccountSubtype =
  | 'bank'
  | 'cash'
  | 'receivable'
  | 'investment'
  | 'other_asset'
  | 'credit_card'
  | 'payable'
  | 'other_liability'
  | 'opening_balance'
  | 'income'
  | 'expense';

export const SUBTYPES_BY_TYPE: Readonly<Record<AccountType, readonly AccountSubtype[]>> = {
  asset: ['bank', 'cash', 'receivable', 'investment', 'other_asset'],
  liability: ['credit_card', 'payable', 'other_liability'],
  equity: ['opening_balance'],
  income: ['income'],
  expense: ['expense'],
};

export type EntryKind =
  | 'opening_balance'
  | 'income'
  | 'expense'
  | 'transfer'
  | 'card_purchase'
  | 'card_payment'
  | 'refund'
  | 'lending'
  | 'loan_repayment_received'
  | 'borrowing'
  | 'loan_repayment_made'
  | 'shared_expense'
  | 'adjustment'
  | 'reversal';

/** A ledger account id (ledger_accounts.id). */
export type LedgerAccountId = number;

export interface JournalLine {
  accountId: LedgerAccountId;
  /** Signed paise: positive = debit, negative = credit. Never zero. */
  amount: Paise;
  memo?: string;
}

/** A calendar date, YYYY-MM-DD, with no time or time zone. */
export type LedgerDate = string;

export interface JournalDraft {
  date: LedgerDate;
  kind: Exclude<EntryKind, 'reversal'>;
  description?: string;
  lines: JournalLine[];
  /** For a refund: the expense it refunds. */
  relatedEntryId?: number;
}

/** True for account types whose balance grows with debits. */
export function isDebitNormal(type: AccountType): boolean {
  return type === 'asset' || type === 'expense';
}

/**
 * Turns the raw sum of an account's signed lines into the balance a person expects to read:
 * an asset of ₹500 shows ₹500, and a card owing ₹2,000 shows ₹2,000 (not −₹2,000).
 */
export function naturalBalance(type: AccountType, rawSum: Paise): Paise {
  // 0 - x rather than -x, so a zero balance is never negative zero.
  return isDebitNormal(type) ? rawSum : 0 - rawSum;
}

/** The inverse of naturalBalance: the signed (debit-positive) amount for a balance as people read it. */
export function rawFromNatural(type: AccountType, natural: number): number {
  return isDebitNormal(type) ? natural : 0 - natural;
}
