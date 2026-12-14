import { findJournalProblem, isLedgerDate, reversalLines, sumLines } from './journal';
import { naturalBalance, rawFromNatural } from './types';
import { PostingRuleError, sharedExpenseEntry, transferEntry, loanRepaymentMadeEntry } from './posting-rules';

describe('journal rules', () => {
  it('validates dates strictly', () => {
    expect(isLedgerDate('2028-02-29')).toBe(true);
    expect(isLedgerDate('2026-02-29')).toBe(false);
    expect(isLedgerDate('2026-1-01')).toBe(false);
  });

  it('sums exactly, beyond the safe-integer range', () => {
    expect(sumLines([{ amount: Number.MAX_SAFE_INTEGER }, { amount: Number.MAX_SAFE_INTEGER }])).toBe(
      2n * BigInt(Number.MAX_SAFE_INTEGER),
    );
  });

  it('accepts a balanced entry', () => {
    expect(
      findJournalProblem({
        date: '2026-12-01',
        kind: 'adjustment',
        lines: [
          { accountId: 1, amount: 5 },
          { accountId: 2, amount: -5 },
        ],
      }),
    ).toBeNull();
  });

  it('reverses by negating every line', () => {
    expect(
      reversalLines([
        { accountId: 1, amount: 5 },
        { accountId: 2, amount: -5 },
      ]),
    ).toEqual([
      { accountId: 1, amount: -5 },
      { accountId: 2, amount: 5 },
    ]);
  });

  it('reads balances the way people expect', () => {
    expect(naturalBalance('asset', 500)).toBe(500);
    expect(naturalBalance('liability', -2000)).toBe(2000);
    expect(rawFromNatural('liability', 2000)).toBe(-2000);
  });
});

describe('posting rules guard their inputs', () => {
  it('refuses a transfer to the same account, and non-positive amounts', () => {
    expect(() => transferEntry({ date: '2026-12-01', amount: 100, from: 1, to: 1 })).toThrow(
      PostingRuleError,
    );
    expect(() => transferEntry({ date: '2026-12-01', amount: 0, from: 1, to: 2 })).toThrow(PostingRuleError);
    expect(() => transferEntry({ date: '2026-12-01', amount: -5, from: 1, to: 2 })).toThrow(PostingRuleError);
  });

  it('refuses shares that reach the total', () => {
    expect(() =>
      sharedExpenseEntry({
        date: '2026-12-01',
        paidFrom: 1,
        expense: 2,
        total: 1000,
        shares: [{ receivable: 3, amount: 1000 }],
      }),
    ).toThrow(PostingRuleError);
  });

  it('splits a loan repayment into principal and interest', () => {
    const draft = loanRepaymentMadeEntry({
      date: '2026-12-01',
      from: 1,
      payable: 2,
      principal: 1000,
      interest: 50,
      interestExpense: 3,
    });
    expect(draft.lines).toEqual([
      { accountId: 2, amount: 1000 },
      { accountId: 3, amount: 50 },
      { accountId: 1, amount: -1050 },
    ]);
  });
});
