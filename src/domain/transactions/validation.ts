import { isLedgerDate } from '@/domain/accounting/journal';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { TransactionInput } from './types';

export type TransactionProblem =
  | 'invalid-date'
  | 'invalid-amount'
  | 'same-account'
  | 'no-shares'
  | 'shares-too-large'
  | 'duplicate-person'
  | 'missing-person'
  | 'text-too-long';

const LIMITS = { description: 200, merchant: 100, notes: 1000, person: 60 } as const;

function validAmount(amount: number): boolean {
  return Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_ABS_PAISE;
}

/** Checks a transaction's own shape. Reference checks (accounts exist, kinds fit) happen in the service. */
export function findTransactionProblem(input: TransactionInput): TransactionProblem | null {
  if (!isLedgerDate(input.date)) return 'invalid-date';
  if (!validAmount(input.amount)) return 'invalid-amount';
  if ((input.description?.length ?? 0) > LIMITS.description) return 'text-too-long';
  if ((input.merchant?.length ?? 0) > LIMITS.merchant) return 'text-too-long';
  if ((input.notes?.length ?? 0) > LIMITS.notes) return 'text-too-long';
  if ((input.type === 'transfer' || input.type === 'card_payment') && input.accountId === input.toAccountId)
    return 'same-account';
  if (input.type === 'shared_expense') {
    if (input.shares.length === 0) return 'no-shares';
    const names = new Set<string>();
    let others = 0;
    for (const share of input.shares) {
      const name = share.personName.trim().toLowerCase();
      if (name.length === 0) return 'missing-person';
      if (name.length > LIMITS.person) return 'text-too-long';
      if (names.has(name)) return 'duplicate-person';
      names.add(name);
      if (!validAmount(share.amount)) return 'invalid-amount';
      others += share.amount;
    }
    if (others >= input.amount) return 'shares-too-large';
  }
  return null;
}

export const TRANSACTION_PROBLEM_TEXT: Record<TransactionProblem, string> = {
  'invalid-date': 'Choose a valid date.',
  'invalid-amount': 'Enter an amount more than ₹0.',
  'same-account': 'Choose two different accounts.',
  'no-shares': 'Add at least one person, or record it as a normal expense.',
  'shares-too-large': 'Other people’s shares must add up to less than the total.',
  'duplicate-person': 'Each person can appear only once.',
  'missing-person': 'Enter each person’s name.',
  'text-too-long': 'Shorten the text.',
};

/** Trims optional text; empty becomes undefined so it is stored as NULL. */
export function cleanText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed;
}
