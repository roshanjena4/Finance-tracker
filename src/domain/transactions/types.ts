import type { LedgerDate } from '@/domain/accounting/types';
import type { Paise } from '@/domain/money/money';

export type AccountKind = 'bank' | 'cash' | 'credit_card';
export type BankAccountType = 'savings' | 'current' | 'salary' | 'other';
export type PaymentMethodKind = 'cash' | 'upi' | 'debit_card' | 'bank_transfer' | 'credit_card' | 'other';
export type CategoryKind = 'income' | 'expense';
export type TransactionType =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'refund'
  | 'shared_expense'
  | 'card_payment'
  | 'card_charge'
  | 'cashback'
  /** Investment events; recorded by InvestmentService. */
  | 'investment'
  /** A person paying back what they owe from shared expenses; recorded by PeopleService. */
  | 'settlement'
  /** Money borrowed, repaid or interest paid on it; recorded by LoanService. */
  | 'loan';

export type ChargeKind = 'annual_fee' | 'interest' | 'late_fee' | 'gst' | 'emi_interest' | 'other';
export const CHARGE_KINDS: readonly ChargeKind[] = [
  'annual_fee',
  'interest',
  'late_fee',
  'gst',
  'emi_interest',
  'other',
];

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
  | (Base & { type: 'refund'; amount: Paise; accountId: number; refundOfId: number })
  /** Paying a card bill from a bank or cash account. Not an expense. */
  | (Base & { type: 'card_payment'; amount: Paise; accountId: number; toAccountId: number })
  /** A fee, interest or other charge billed to a card. An expense. */
  | (Base & {
      type: 'card_charge';
      amount: Paise;
      accountId: number;
      categoryId: number;
      chargeKind: ChargeKind;
    })
  /** Cashback credited to a card. Income (product decision, 14 December 2026). */
  | (Base & { type: 'cashback'; amount: Paise; accountId: number; categoryId: number });

/**
 * Which payment methods can move money in which account (MASTER_REQUIREMENTS §6):
 * cash is cash; UPI, debit cards and bank transfers act on a bank account; "Other" fits either.
 * A UPI app never has a balance of its own: the linked bank account changes.
 */
export function methodFitsAccount(method: PaymentMethodKind, account: AccountKind): boolean {
  if (method === 'other') return true;
  if (method === 'cash') return account === 'cash';
  if (method === 'credit_card') return account === 'credit_card';
  return account === 'bank';
}

/**
 * Which kinds of account each transaction may use (MASTER_REQUIREMENTS §7, §10): a card is spent
 * on, refunded to, charged and credited with cashback, and paid from a bank or cash account. Income
 * and transfers move between bank and cash accounts only.
 */
export function accountKindsFor(type: TransactionType, role: 'account' | 'to'): readonly AccountKind[] {
  if (role === 'to')
    return type === 'card_payment' ? ['credit_card'] : type === 'transfer' ? ['bank', 'cash'] : [];
  switch (type) {
    case 'income':
    case 'transfer':
    case 'card_payment':
    case 'investment':
    case 'settlement':
    case 'loan':
      return ['bank', 'cash'];
    case 'card_charge':
    case 'cashback':
      return ['credit_card'];
    case 'expense':
    case 'refund':
    case 'shared_expense':
      return ['bank', 'cash', 'credit_card'];
  }
}

export function categoryKindFor(type: TransactionType): CategoryKind | null {
  if (type === 'income' || type === 'cashback') return 'income';
  if (
    type === 'transfer' ||
    type === 'card_payment' ||
    type === 'investment' ||
    type === 'settlement' ||
    type === 'loan'
  )
    return null;
  return 'expense';
}
