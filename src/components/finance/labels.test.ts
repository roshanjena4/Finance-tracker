import { formatINR } from '@/domain/money/money';
import type { TransactionRecord } from '@/services/transaction-service';
import { deleteEffect } from './labels';

const base = {
  id: 1,
  status: 'active',
  journalEntryId: 1,
  date: '2026-12-01',
  amount: 50_000,
  accountId: 1,
  accountName: 'Example SBI',
  toAccountId: null,
  toAccountName: null,
  categoryId: 1,
  categoryName: 'Food',
  categoryParentName: null,
  categoryIcon: null,
  categoryColor: null,
  paymentMethodId: 1,
  paymentMethodName: 'Google Pay',
  refundOfId: null,
  chargeKind: null,
  accountKind: 'bank',
  investmentId: null,
  investmentName: null,
  investmentType: null,
  investmentAction: null,
  unitsMilli: null,
  realizedGain: null,
  personId: null,
  personName: null,
  loanId: null,
  loanAction: null,
  loanLender: null,
  description: null,
  merchant: null,
  notes: null,
  attachmentCount: 0,
  createdAt: '',
  updatedAt: '',
} satisfies Omit<TransactionRecord, 'type'>;

describe('deleteEffect', () => {
  it('describes the effect on banks and cards in plain words', () => {
    expect(deleteEffect({ ...base, type: 'expense' }, formatINR)).toBe(
      'Example SBI goes back up by ₹500.00.',
    );
    expect(
      deleteEffect(
        { ...base, type: 'expense', accountKind: 'credit_card', accountName: 'Example Card' },
        formatINR,
      ),
    ).toBe('Example Card owes ₹500.00 less.');
    expect(
      deleteEffect(
        { ...base, type: 'cashback', accountKind: 'credit_card', accountName: 'Example Card' },
        formatINR,
      ),
    ).toBe('Example Card owes ₹500.00 more.');
    expect(deleteEffect({ ...base, type: 'card_payment', toAccountName: 'Example Card' }, formatINR)).toBe(
      'Example SBI goes back up by ₹500.00, and Example Card owes ₹500.00 more again.',
    );
  });
});
