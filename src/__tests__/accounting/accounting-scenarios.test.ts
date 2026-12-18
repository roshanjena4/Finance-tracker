/**
 * The mandatory accounting scenarios (MASTER_REQUIREMENTS §7 and §24). Numbers follow the
 * requirement's own examples. Scenarios for investments, IPOs and recurring items arrive with
 * Phases 6 and 7.
 */
import {
  cardPaymentEntry,
  cardPurchaseEntry,
  expenseEntry,
  incomeEntry,
  lendingEntry,
  loanRepaymentReceivedEntry,
  openingBalanceEntry,
  refundEntry,
  sharedExpenseEntry,
  transferEntry,
} from '@/domain/accounting/posting-rules';
import { createLedger, rupees } from './ledger-fixture';

const D = '2026-12-01';

describe('mandatory accounting scenarios', () => {
  it('1. income increases the correct account', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      incomeEntry({ date: D, amount: rupees(40_000), into: accounts.sbi, income: accounts.income }),
    );
    expect(await balances.balance(accounts.sbi)).toBe(4_000_000);
    expect(await balances.balance(accounts.income)).toBe(4_000_000);
    expect(await balances.balance(accounts.icici)).toBe(0);
  });

  it('2. expense decreases the correct account', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.cash,
        openingEquity: accounts.opening,
        amount: rupees(2_000),
      }),
    );
    await accounting.post(
      expenseEntry({ date: D, amount: rupees(500), from: accounts.cash, expense: accounts.expense }),
    );
    expect(await balances.balance(accounts.cash)).toBe(rupees(1_500));
    expect(await balances.balance(accounts.expense)).toBe(rupees(500));
  });

  it('3–4. transfer updates both accounts and creates no income or expense', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(10_000),
      }),
    );
    await accounting.post(
      transferEntry({ date: D, amount: rupees(5_000), from: accounts.sbi, to: accounts.icici }),
    );
    expect(await balances.balance(accounts.sbi)).toBe(rupees(5_000));
    expect(await balances.balance(accounts.icici)).toBe(rupees(5_000));
    expect(await balances.periodTotals(D, D)).toMatchObject({ income: 0, expenses: 0 });
  });

  it('5–6. card purchase increases the liability, records the expense once, leaves the bank alone', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(10_000),
      }),
    );
    await accounting.post(
      cardPurchaseEntry({ date: D, amount: rupees(2_000), card: accounts.card, expense: accounts.expense }),
    );
    expect(await balances.balance(accounts.card)).toBe(rupees(2_000));
    expect(await balances.periodTotals(D, D)).toMatchObject({ income: 0, expenses: rupees(2_000) });
    expect(await balances.balance(accounts.sbi)).toBe(rupees(10_000));
  });

  it('7–8. card payment decreases the bank and the liability, with no new expense', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(10_000),
      }),
    );
    await accounting.post(
      cardPurchaseEntry({ date: D, amount: rupees(2_000), card: accounts.card, expense: accounts.expense }),
    );
    await accounting.post(
      cardPaymentEntry({
        date: '2026-12-15',
        amount: rupees(2_000),
        card: accounts.card,
        from: accounts.sbi,
      }),
    );
    expect(await balances.balance(accounts.sbi)).toBe(rupees(8_000));
    expect(await balances.balance(accounts.card)).toBe(0);
    expect(await balances.periodTotals(D, '2026-12-31')).toMatchObject({
      income: 0,
      expenses: rupees(2_000),
    });
  });

  it('9. refund reverses the correct expense and links to it', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(1_000),
      }),
    );
    const original = await accounting.post(
      expenseEntry({ date: D, amount: rupees(800), from: accounts.sbi, expense: accounts.expense }),
    );
    const refund = await accounting.post(
      refundEntry({
        date: '2026-12-05',
        amount: rupees(300),
        into: accounts.sbi,
        expense: accounts.expense,
        originalEntryId: original,
      }),
    );
    expect(await balances.balance(accounts.expense)).toBe(rupees(500));
    expect(await balances.balance(accounts.sbi)).toBe(rupees(500));
    expect((await accounting.getEntry(refund))?.relatedEntryId).toBe(original);
  });

  it('10–11. lending creates a receivable; principal repayment reduces it and is not income', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(20_000),
      }),
    );
    await accounting.post(
      lendingEntry({ date: D, amount: rupees(10_000), from: accounts.sbi, receivable: accounts.friend }),
    );
    expect(await balances.balance(accounts.friend)).toBe(rupees(10_000));
    expect(await balances.periodTotals(D, D)).toMatchObject({ income: 0, expenses: 0 });

    await accounting.post(
      loanRepaymentReceivedEntry({
        date: '2026-12-20',
        into: accounts.sbi,
        receivable: accounts.friend,
        principal: rupees(2_000),
      }),
    );
    expect(await balances.balance(accounts.friend)).toBe(rupees(8_000));
    expect(await balances.balance(accounts.sbi)).toBe(rupees(12_000));
    expect((await balances.periodTotals(D, '2026-12-31')).income).toBe(0);
  });

  it('interest received on a loan is separate income', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(10_000),
      }),
    );
    await accounting.post(
      lendingEntry({ date: D, amount: rupees(10_000), from: accounts.sbi, receivable: accounts.friend }),
    );
    await accounting.post(
      loanRepaymentReceivedEntry({
        date: D,
        into: accounts.sbi,
        receivable: accounts.friend,
        principal: rupees(2_000),
        interest: rupees(150),
        interestIncome: accounts.interestIncome,
      }),
    );
    expect(await balances.balance(accounts.friend)).toBe(rupees(8_000));
    expect(await balances.balance(accounts.interestIncome)).toBe(rupees(150));
  });

  it('16. shared expense separates the personal expense from the receivable; the full outflow leaves the account', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(5_000),
      }),
    );
    await accounting.post(
      sharedExpenseEntry({
        date: D,
        paidFrom: accounts.sbi,
        expense: accounts.expense,
        total: rupees(3_000),
        shares: [{ receivable: accounts.friend, amount: rupees(1_000) }],
      }),
    );
    expect(await balances.balance(accounts.sbi)).toBe(rupees(2_000));
    expect(await balances.balance(accounts.expense)).toBe(rupees(2_000));
    expect(await balances.balance(accounts.friend)).toBe(rupees(1_000));
  });

  it('17. net worth is assets minus liabilities, never counting a credit limit', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(50_000),
      }),
    );
    await accounting.post(
      lendingEntry({ date: D, amount: rupees(10_000), from: accounts.sbi, receivable: accounts.friend }),
    );
    await accounting.post(
      cardPurchaseEntry({ date: D, amount: rupees(2_000), card: accounts.card, expense: accounts.expense }),
    );
    expect(await balances.netWorth()).toEqual({
      assets: rupees(50_000),
      liabilities: rupees(2_000),
      netWorth: rupees(48_000),
    });
  });

  it('18. paise calculations never round', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: D,
        account: accounts.cash,
        openingEquity: accounts.opening,
        amount: 1_000,
      }),
    );
    for (let i = 0; i < 10; i += 1) {
      await accounting.post(
        expenseEntry({ date: D, amount: 10, from: accounts.cash, expense: accounts.expense }),
      );
      await accounting.post(
        expenseEntry({ date: D, amount: 20, from: accounts.cash, expense: accounts.expense }),
      );
    }
    expect(await balances.balance(accounts.expense)).toBe(300);
    expect(await balances.balance(accounts.cash)).toBe(700);
    await accounting.post(
      incomeEntry({ date: D, amount: 9_999_999_999_999, into: accounts.icici, income: accounts.income }),
    );
    expect(await balances.balance(accounts.icici)).toBe(9_999_999_999_999);
  });

  it('the whole ledger always balances', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      incomeEntry({ date: D, amount: rupees(40_000), into: accounts.sbi, income: accounts.income }),
    );
    await accounting.post(
      cardPurchaseEntry({ date: D, amount: rupees(2_000), card: accounts.card, expense: accounts.expense }),
    );
    await accounting.post(
      transferEntry({ date: D, amount: rupees(5_000), from: accounts.sbi, to: accounts.cash }),
    );
    expect(await balances.trialBalanceDifference()).toBe(0);
  });

  it('historical balances read the ledger as of a date', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      incomeEntry({
        date: '2026-11-01',
        amount: rupees(40_000),
        into: accounts.sbi,
        income: accounts.income,
      }),
    );
    await accounting.post(
      expenseEntry({
        date: '2026-12-02',
        amount: rupees(500),
        from: accounts.sbi,
        expense: accounts.expense,
      }),
    );
    expect(await balances.balance(accounts.sbi, '2026-11-30')).toBe(rupees(40_000));
    expect(await balances.balance(accounts.sbi, '2026-12-31')).toBe(rupees(39_500));
    expect(await balances.periodTotals('2026-11-01', '2026-11-30')).toMatchObject({
      income: rupees(40_000),
      expenses: 0,
    });
  });
});
