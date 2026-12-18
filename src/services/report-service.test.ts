import { BudgetService } from './budget-service';
import { InvestmentService } from './investment-service';
import { IpoService } from './ipo-service';
import { NetWorthService } from './net-worth-service';
import { RecurringService } from './recurring-service';
import { ReportService } from './report-service';
import { createFinance, fund } from '@/test-utils/finance';

const TODAY = '2026-12-14';

/** Accounts open on 1 Dec 2026 unless a test spends earlier. */
async function setup(openingDate?: string) {
  const f = await createFinance(openingDate); // SBI ₹50,000, ICICI ₹0, cash ₹2,000
  const reports = new ReportService(f.db, f.platform.files);
  const inv = new InvestmentService(f.db, f.platform.files);
  const card = await f.accounts.create({
    kind: 'credit_card',
    name: 'Example Card',
    bankName: 'Example Bank',
    accountType: 'credit_card',
    openingBalance: 0,
    openingDate: '2026-10-01',
    creditLimit: 10_000_000,
    statementDay: 5,
    dueDay: 25,
    paymentSourceAccountId: f.ids.sbi,
  });
  const cardMethod = (await f.methods.list()).find((m) => m.kind === 'credit_card')?.id ?? 0;
  return { f, reports, inv, card, cardMethod };
}

describe('ReportService', () => {
  it('splits assets and liabilities and agrees with net worth; limits and blocked IPO money count once', async () => {
    const { f, reports, inv, card, cardMethod } = await setup();
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-02',
      amount: 300_000,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    });
    const stock = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: '2026-12-03',
      initial: {
        funding: 'account',
        accountId: f.ids.sbi,
        paymentMethodId: f.ids.bankTransfer,
        date: '2026-12-03',
        amount: 1_000_000,
        unitsMilli: 10_000,
      },
    });
    await inv.updatePrice(stock, '2026-12-10', 11_000_000);
    await new IpoService(f.db, f.platform.files).apply({
      company: 'Example IPO Ltd',
      ipoName: '',
      applicationDate: '2026-12-11',
      accountId: f.ids.sbi,
      appliedAmount: 1_500_000,
      mandateReference: '',
      blocked: true,
      notes: '',
    });
    const s = await reports.balanceSheet(TODAY);
    expect(s).toMatchObject({
      bank: 4_000_000, // ₹50,000 − ₹10,000 shares; the ₹15,000 IPO block stays inside it
      cash: 200_000,
      investmentsTotal: 1_100_000,
      cardsOwed: 300_000,
      assets: 5_300_000,
      liabilities: 300_000,
      netWorth: 5_000_000,
    });
    expect(s.investments).toEqual([{ type: 'stock', value: 1_100_000 }]);
    const net = await new NetWorthService(f.db, f.platform.files).netWorth();
    expect(net.netWorth).toBe(s.netWorth);
    expect((await reports.dashboard(TODAY)).availableCredit).toBe(9_700_000);
  });

  it('past net worth uses the price entered on or before that date', async () => {
    const { reports, inv, f } = await setup();
    const stock = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: '2026-12-01',
      initial: {
        funding: 'account',
        accountId: f.ids.sbi,
        paymentMethodId: f.ids.bankTransfer,
        date: '2026-12-01',
        amount: 1_000_000,
        unitsMilli: 10_000,
      },
    });
    await inv.updatePrice(stock, '2026-12-05', 12_000_000);
    await inv.updatePrice(stock, '2026-12-12', 9_000_000);
    expect((await reports.balanceSheet('2026-12-04')).investmentsTotal).toBe(1_000_000);
    expect((await reports.balanceSheet('2026-12-06')).investmentsTotal).toBe(1_200_000);
    expect((await reports.balanceSheet('2026-12-13')).investmentsTotal).toBe(900_000);
    const history = await reports.netWorthHistory('2026-12', 3, TODAY);
    expect(history.map((h) => [h.month, h.asOf, h.netWorth])).toEqual([
      ['2026-10', '2026-10-31', 0],
      ['2026-11', '2026-11-30', 0],
      ['2026-12', TODAY, 5_200_000 - 1_000_000 + 900_000],
    ]);
  });

  it('savings is income − expenses; transfers, card bills, investments and gains are not', async () => {
    const { f, reports, inv, card, cardMethod } = await setup();
    const add = (input: Parameters<typeof f.transactions.create>[0]) => f.transactions.create(input);
    await add({
      type: 'income',
      date: '2026-12-01',
      amount: 5_000_000,
      accountId: f.ids.icici,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
    });
    await add({
      type: 'expense',
      date: '2026-12-02',
      amount: 1_000_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    await add({
      type: 'expense',
      date: '2026-12-03',
      amount: 500_000,
      accountId: card,
      categoryId: f.ids.transport,
      paymentMethodId: cardMethod,
    });
    await add({
      type: 'transfer',
      date: '2026-12-04',
      amount: 1_000_000,
      accountId: f.ids.icici,
      toAccountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    await add({
      type: 'card_payment',
      date: '2026-12-06',
      amount: 500_000,
      accountId: f.ids.sbi,
      toAccountId: card,
      paymentMethodId: f.ids.bankTransfer,
    });
    const stock = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: '2026-12-07',
      initial: {
        funding: 'account',
        accountId: f.ids.sbi,
        paymentMethodId: f.ids.bankTransfer,
        date: '2026-12-07',
        amount: 1_000_000,
        unitsMilli: 10_000,
      },
    });
    await inv.record(stock, {
      action: 'sell',
      date: '2026-12-08',
      amount: 600_000,
      unitsMilli: 5_000,
      gain: 100_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    // A pending recurring entry is not activity.
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Rent',
      type: 'expense',
      amount: 2_000_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: '2026-12-01',
      endDate: null,
    });
    await recurring.generate(TODAY);

    const r = await reports.monthReport('2026-12', TODAY);
    expect(r.summary).toEqual({
      income: 5_000_000,
      expenses: 1_500_000,
      savings: 3_500_000,
      savingsPercent: 70,
      gains: 100_000,
    });
    expect(r.expenseCategories.map((c) => [c.name, c.amount])).toEqual([
      ['Food & Dining', 1_000_000],
      ['Transportation', 500_000],
    ]);
    expect(r.incomeCategories.map((c) => [c.name, c.amount])).toEqual([['Income', 5_000_000]]);
    expect(r.byAccount.map((a) => [a.name, a.amount])).toEqual([
      ['Example SBI', 1_000_000],
      ['Example Card', 500_000],
    ]);
    expect(r.byMethod.reduce((s, m) => s + m.amount, 0)).toBe(1_500_000);
    expect(r.cards).toMatchObject([{ name: 'Example Card', payments: 500_000, owed: 0 }]);
    expect(r.investments).toMatchObject({ realized: 100_000, income: 0 });
    expect(r.sheet.netWorth).toBe(
      r.accounts.reduce((s, a) => s + (a.kind === 'credit_card' ? -a.balance : a.balance), 0) +
        r.sheet.investmentsTotal,
    );
  });

  it('compares two months in detail, including categories missing from one month', async () => {
    const { f, reports } = await setup('2026-01-01');
    await fund(f, f.ids.cash, 100_000);
    await f.transactions.create({
      type: 'expense',
      date: '2026-11-15',
      amount: 200_000,
      accountId: f.ids.cash,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.cashMethod,
    });
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 300_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-06',
      amount: 100_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.gpay,
    });
    await new BudgetService(f.db).saveMonth('2026-12', {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 250_000, warningPercent: 80 }],
    });
    const c = await reports.compare('2026-11', '2026-12', TODAY);
    expect(c.summary.find((r) => r.key === 'expenses')).toMatchObject({
      a: 200_000,
      b: 400_000,
      change: 200_000,
      percent: 100,
    });
    expect(c.categories.map((r) => [r.label, r.a, r.b])).toEqual([
      ['Food & Dining', 200_000, 300_000],
      ['Transportation', 0, 100_000],
    ]);
    expect(c.methods.map((r) => r.label).sort()).toEqual(['Cash', 'Google Pay']);
    expect(c.budgets).toEqual([
      {
        key: String(f.ids.food),
        label: 'Food & Dining',
        aBudget: null,
        aSpent: 0,
        bBudget: 250_000,
        bSpent: 300_000,
      },
    ]);
    expect(c.assets.map((r) => r.key)).toEqual(['bank', 'cash', 'total']);
  });

  it('lists upcoming card bills and recurring payments for the dashboard', async () => {
    const { f, reports, card, cardMethod } = await setup();
    await f.transactions.create({
      type: 'expense',
      date: '2026-11-20',
      amount: 400_000,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    });
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Mobile recharge',
      type: 'expense',
      amount: 29_900,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.gpay,
      frequency: 'monthly',
      every: 1,
      startDate: '2026-12-20',
      endDate: null,
    });
    const d = await reports.dashboard(TODAY);
    expect(d.bills).toMatchObject([
      { name: 'Example Card', dueDate: '2026-12-25', remaining: 400_000, overdue: false },
    ]);
    expect(d.recurring).toMatchObject([{ name: 'Mobile recharge', date: '2026-12-20', amount: 29_900 }]);
    expect(d.month.expenses).toBe(0);
  });

  it('ranks this month’s spending categories, compares with last month and lists recent entries', async () => {
    const { f, reports } = await setup('2026-01-01');
    const spend = (date: string, amount: number, categoryId: number) =>
      f.transactions.create({
        type: 'expense',
        date,
        amount,
        accountId: f.ids.sbi,
        categoryId,
        paymentMethodId: f.ids.gpay,
      });
    await spend('2026-11-10', 400_000, f.ids.food); // last month
    await spend('2026-12-03', 600_000, f.ids.food);
    await spend('2026-12-05', 200_000, f.ids.food);
    await spend('2026-12-07', 200_000, f.ids.transport);

    const d = await reports.dashboard(TODAY);
    expect(d.topSpending).toMatchObject([
      { categoryId: f.ids.food, name: 'Food & Dining', amount: 800_000, percent: 80 },
      { categoryId: f.ids.transport, name: 'Transportation', amount: 200_000, percent: 20 },
    ]);
    // The categories are the same spending the month total counts.
    expect(d.topSpending.reduce((s, c) => s + c.amount, 0)).toBe(d.month.expenses);
    expect(d.previousMonth.expenses).toBe(400_000);
    expect(d.change).toEqual({ income: null, expenses: 150 });
    // Newest first; opening balances are not transactions.
    expect(d.recent.map((t) => t.date)).toEqual(['2026-12-07', '2026-12-05', '2026-12-03', '2026-11-10']);
  });
});

describe('percentChange', () => {
  it('rounds to whole percent and has no value without a base', async () => {
    const { percentChange } = await import('./report-service');
    expect(percentChange(400_000, 1_000_000)).toBe(150);
    expect(percentChange(1_000_000, 750_000)).toBe(-25);
    expect(percentChange(0, 500)).toBeNull();
  });
});

describe('report figures added for the redesigned screens', () => {
  it('gives every breakdown row its share of the total', async () => {
    const { withShares } = await import('./report-service');
    expect(withShares([{ amount: 300 }, { amount: 100 }, { amount: -50 }]).map((r) => r.share)).toEqual([
      75, 25, 0,
    ]);
    expect(withShares([{ amount: 0 }]).map((r) => r.share)).toEqual([0]);
  });

  it('analytics totals a period and averages spending per month', async () => {
    const { f, reports } = await setup('2026-01-01');
    const spend = (date: string, amount: number) =>
      f.transactions.create({
        type: 'expense',
        date,
        amount,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      });
    await spend('2026-10-05', 300_000);
    await spend('2026-12-05', 600_000);
    const a = await reports.analytics(3, TODAY);
    expect(a).toMatchObject({ from: '2026-10-01', to: TODAY, averageMonthlySpend: 300_000 });
    expect(a.summary.expenses).toBe(900_000);
    expect(a.trend).toHaveLength(6);
    expect(a.breakdown.expenseCategories).toMatchObject([{ name: 'Food & Dining', share: 100 }]);
    expect((await reports.analytics(1, TODAY)).summary.expenses).toBe(600_000);
  });

  it('says whether each headline change is good news: less spending is', async () => {
    const { f, reports } = await setup('2026-01-01');
    await f.transactions.create({
      type: 'expense',
      date: '2026-11-05',
      amount: 400_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 100_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    const c = await reports.compare('2026-11', '2026-12', TODAY);
    const byKey = new Map(c.headline.map((h) => [h.key, h]));
    expect(byKey.get('expenses')).toMatchObject({
      a: 400_000,
      b: 100_000,
      change: -300_000,
      favourable: true,
    });
    expect(byKey.get('savings')).toMatchObject({ change: 300_000, favourable: true });
    expect(byKey.get('income')).toMatchObject({ change: 0, favourable: null });
  });

  it('works out the debt ratio and its band', async () => {
    const { debtLevelOf } = await import('./report-service');
    expect([debtLevelOf(2999), debtLevelOf(3000), debtLevelOf(6000), debtLevelOf(6001)]).toEqual([
      'low',
      'moderate',
      'moderate',
      'high',
    ]);
    const { f, reports, card, cardMethod } = await setup();
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-02',
      amount: 1_300_000,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    });
    // Assets ₹52,000 (SBI ₹50,000 + cash ₹2,000); the card owes ₹13,000: 25%.
    const o = await reports.netWorthOverview(TODAY);
    expect(o.sheet.liabilities).toBe(1_300_000);
    expect(o).toMatchObject({ debtRatioBps: 2500, debtLevel: 'low' });
  });
});
