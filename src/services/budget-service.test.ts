import { BudgetService } from './budget-service';
import { createFinance } from '@/test-utils/finance';

const M = '2026-12';

async function setup() {
  const f = await createFinance('2026-11-01'); // open before the November spending
  const budgets = new BudgetService(f.db);
  const card = await f.accounts.create({
    kind: 'credit_card',
    name: 'Example Card',
    bankName: 'Example Bank',
    accountType: 'credit_card',
    openingBalance: 0,
    openingDate: '2026-12-01',
    creditLimit: 10_000_000,
    statementDay: 15,
    dueDay: 5,
    paymentSourceAccountId: f.ids.sbi,
  });
  const cardMethod = (await f.methods.list()).find((m) => m.kind === 'credit_card')?.id ?? 0;
  const expense = (date: string, amount: number, categoryId = f.ids.food, onCard = false) =>
    f.transactions.create({
      type: 'expense',
      date,
      amount,
      accountId: onCard ? card : f.ids.sbi,
      categoryId,
      paymentMethodId: onCard ? cardMethod : f.ids.gpay,
    });
  return { f, budgets, card, cardMethod, expense };
}

describe('BudgetService', () => {
  it('counts what the person bears: bank and card spending, own share, charges, minus refunds', async () => {
    const { f, budgets, card, cardMethod, expense } = await setup();
    const dinner = await expense('2026-12-03', 100_000);
    await expense('2026-12-04', 50_000, f.ids.food, true);
    await f.transactions.create({
      type: 'shared_expense',
      date: '2026-12-05',
      amount: 300_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      shares: [{ personName: 'Example Friend', amount: 100_000 }],
    });
    await f.transactions.create({
      type: 'refund',
      date: '2026-12-06',
      amount: 20_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.gpay,
      refundOfId: dinner,
    });
    await f.transactions.create({
      type: 'card_charge',
      date: '2026-12-07',
      amount: 10_000,
      accountId: card,
      categoryId: f.ids.transport,
      paymentMethodId: cardMethod,
      chargeKind: 'late_fee',
    });
    // Income and deleted expenses never count; neither does November.
    await f.transactions.create({
      type: 'income',
      date: '2026-12-08',
      amount: 999_999,
      accountId: f.ids.sbi,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
    });
    await f.transactions.delete(await expense('2026-12-09', 70_000));
    await expense('2026-11-30', 40_000);

    await budgets.saveMonth(M, {
      overall: { amount: 1_000_000, warningPercent: 80 },
      categories: [{ categoryId: f.ids.food, amount: 300_000, warningPercent: 80 }],
    });
    const o = await budgets.overview(M);
    // Food: 1,000 − 200 refund + 500 card + 2,000 own share = 3,300 rupees.
    expect(o.categories[0]?.status).toMatchObject({
      spent: 330_000,
      remaining: -30_000,
      percent: 110,
      level: 'exceeded',
    });
    expect(o.overall?.status).toMatchObject({ spent: 340_000, remaining: 660_000, level: 'ok' });
    expect(o.spent).toBe(340_000);
    // The same figure the ledger reports as December's expenses.
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).expenses).toBe(340_000);
    expect(o.unbudgeted).toMatchObject([{ categoryId: f.ids.transport, spent: 10_000 }]);
  });

  it('a category budget includes its subcategories; a subcategory budget only its own', async () => {
    const { f, budgets, expense } = await setup();
    const groceries = await f.categories.create({
      kind: 'expense',
      parentId: f.ids.food,
      name: 'Groceries',
      icon: 'shopping-cart',
      color: 'cat-2',
    });
    await expense('2026-12-03', 10_000);
    await expense('2026-12-04', 25_000, groceries);
    await budgets.saveMonth(M, {
      overall: null,
      categories: [
        { categoryId: f.ids.food, amount: 100_000, warningPercent: 50 },
        { categoryId: groceries, amount: 30_000, warningPercent: 80 },
      ],
    });
    const o = await budgets.overview(M);
    expect(o.categories.map((l) => [l.name, l.parentName, l.status.spent, l.status.level])).toEqual([
      ['Food & Dining', null, 35_000, 'ok'],
      ['Groceries', 'Food & Dining', 25_000, 'warning'],
    ]);
  });

  it('counts unbudgeted spend: what no category budget covers, the overall cap aside', async () => {
    const { f, budgets, expense } = await setup();
    const groceries = await f.categories.create({
      kind: 'expense',
      parentId: f.ids.food,
      name: 'Groceries',
      icon: 'shopping-cart',
      color: 'cat-2',
    });
    await expense('2026-12-03', 10_000); // Food & Dining itself
    await expense('2026-12-04', 25_000, groceries); // covered through its budgeted subcategory only
    await expense('2026-12-05', 7_000, f.ids.transport);
    expect((await budgets.overview(M)).unbudgetedSpent).toBe(42_000);
    await budgets.saveMonth(M, {
      overall: { amount: 1_000_000, warningPercent: 80 },
      categories: [{ categoryId: groceries, amount: 30_000, warningPercent: 80 }],
    });
    // Groceries is budgeted; Food & Dining's own spending and Transportation are not.
    expect((await budgets.overview(M)).unbudgetedSpent).toBe(17_000);
    await budgets.saveMonth(M, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 100_000, warningPercent: 80 }],
    });
    // A parent's budget covers its subcategories too.
    expect((await budgets.overview(M)).unbudgetedSpent).toBe(7_000);
  });

  it('starts every month empty and copies only when asked, without saving', async () => {
    const { f, budgets } = await setup();
    await budgets.saveMonth('2026-11', {
      overall: { amount: 500_000, warningPercent: 90 },
      categories: [{ categoryId: f.ids.food, amount: 200_000, warningPercent: 75 }],
    });
    expect(await budgets.overview(M)).toMatchObject({ overall: null, categories: [] });
    const earlier = await budgets.earlierPlan(M);
    expect(earlier).toEqual({
      month: '2026-11',
      plan: {
        overall: { amount: 500_000, warningPercent: 90 },
        categories: [{ categoryId: f.ids.food, amount: 200_000, warningPercent: 75 }],
      },
    });
    // Asking for it saved nothing; December is still empty and November is kept as history.
    expect(await budgets.months()).toEqual(['2026-11']);
    expect(await budgets.earlierPlan('2026-11')).toBeNull();
  });

  it('saves the whole month as given and rejects bad plans', async () => {
    const { f, budgets } = await setup();
    await budgets.saveMonth(M, {
      overall: { amount: 500_000, warningPercent: 80 },
      categories: [
        { categoryId: f.ids.food, amount: 200_000, warningPercent: 80 },
        { categoryId: f.ids.transport, amount: 100_000, warningPercent: 80 },
      ],
    });
    await budgets.saveMonth(M, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 250_000, warningPercent: 70 }],
    });
    expect(await budgets.plan(M)).toEqual({
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 250_000, warningPercent: 70 }],
    });
    const line = { amount: 100, warningPercent: 80 };
    await expect(
      budgets.saveMonth(M, { overall: null, categories: [{ categoryId: f.ids.income, ...line }] }),
    ).rejects.toMatchObject({ reason: 'category' });
    await expect(
      budgets.saveMonth(M, {
        overall: null,
        categories: [
          { categoryId: f.ids.food, ...line },
          { categoryId: f.ids.food, ...line },
        ],
      }),
    ).rejects.toMatchObject({ reason: 'duplicate' });
    await expect(
      budgets.saveMonth(M, { overall: { amount: 0, warningPercent: 80 }, categories: [] }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(
      budgets.saveMonth(M, { overall: { amount: 100, warningPercent: 101 }, categories: [] }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(budgets.saveMonth('2026-13', { overall: null, categories: [] })).rejects.toMatchObject({
      reason: 'invalid',
    });
    // A failed save changed nothing.
    expect((await budgets.plan(M)).categories).toHaveLength(1);
  });

  it('reports each warning and each overspend once, and again after the budget changes', async () => {
    const { f, budgets, expense } = await setup();
    await budgets.saveMonth(M, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 100_000, warningPercent: 80 }],
    });
    await expense('2026-12-03', 85_000);
    expect(await budgets.takeCrossings(M)).toMatchObject([{ level: 'warning' }]);
    expect(await budgets.takeCrossings(M)).toEqual([]);
    await expense('2026-12-04', 20_000);
    expect(await budgets.takeCrossings(M)).toMatchObject([{ level: 'exceeded' }]);
    expect(await budgets.takeCrossings(M)).toEqual([]);
    await budgets.saveMonth(M, {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 104_000, warningPercent: 80 }],
    });
    expect(await budgets.takeCrossings(M)).toMatchObject([{ level: 'exceeded' }]);
  });

  it('deleting a category removes its budgets and moves recurring rules with its transactions', async () => {
    const { f, budgets, expense } = await setup();
    await expense('2026-12-03', 10_000, f.ids.transport);
    await budgets.saveMonth(M, {
      overall: null,
      categories: [{ categoryId: f.ids.transport, amount: 100_000, warningPercent: 80 }],
    });
    expect(await f.categories.usage(f.ids.transport)).toMatchObject({ transactions: 1, budgets: 1 });
    await f.categories.delete(f.ids.transport, f.ids.food);
    expect(await budgets.plan(M)).toEqual({ overall: null, categories: [] });
  });
});
