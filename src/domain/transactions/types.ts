import type { LedgerDate } from '@/domain/accounting/types';
import type { Paise } from '@/domain/money/money';

export type AccountKind = 'bank' | 'cash';
export type BankAccountType = 'savings' | 'current' | 'salary' | 'other';
export type PaymentMethodKind = 'cash' | 'upi' | 'debit_card' | 'bank_transfer' | 'other';
export type CategoryKind = 'income' | 'expense';
export type TransactionType = 'income' | 'expense' | 'transfer' | 'refund' | 'shared_expense';

export const CATEGORY_COLORS = [
  'cat-1',
  'cat-2',
  'cat-3',
  'cat-4',
  'cat-5',
  'cat-6',
  'cat-7',
  'cat-8',
  'cat-9',
  'cat-10',
] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export interface TransactionDetails {
  description?: string | undefined;
  merchant?: string | undefined;
  notes?: string | undefined;
}

interface Base extends TransactionDetails {
  date: LedgerDate;
  paymentMethodId: number;
}

export type TransactionInput =
  | (Base & { type: 'income'; amount: Paise; accountId: number; categoryId: number })
  | (Base & { type: 'expense'; amount: Paise; accountId: number; categoryId: number })
  | (Base & { type: 'transfer'; amount: Paise; accountId: number; toAccountId: number })
  | (Base & {
      type: 'shared_expense';
      /** The full bill paid from the account. */
      amount: Paise;
      accountId: number;
      categoryId: number;
      /** What each other person owes; the rest is the person's own expense. */
      shares: { personName: string; amount: Paise }[];
    })
  | (Base & { type: 'refund'; amount: Paise; accountId: number; refundOfId: number });

/**
 * Which payment methods can move money in which account (MASTER_REQUIREMENTS §6):
 * cash is cash; UPI, debit cards and bank transfers act on a bank account; "Other" fits either.
 * A UPI app never has a balance of its own: the linked bank account changes.
 */
export function methodFitsAccount(method: PaymentMethodKind, account: AccountKind): boolean {
  if (method === 'other') return true;
  if (method === 'cash') return account === 'cash';
  return account === 'bank';
}

export function categoryKindFor(type: TransactionType): CategoryKind | null {
  if (type === 'income') return 'income';
  if (type === 'transfer') return null;
  return 'expense';
}
