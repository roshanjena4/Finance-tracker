import { createFinance } from '@/test-utils/finance';

describe('CategoryService', () => {
  it('provides the eight default categories from the requirements, plus cashback (Phase 5)', async () => {
    const f = await createFinance();
    expect((await f.categories.tree()).map((c) => c.name)).toEqual([
      'Income',
      'Cashback & rewards',
      'Housing & Utilities',
      'Food & Dining',
      'Transportation',
      'Personal & Shopping',
      'Family & Lifestyle',
      'Financial',
      'Investments & Assets',
    ]);
  });

  it('adds subcategories of the same kind only, with unique names per parent', async () => {
    const f = await createFinance();
    await f.categories.create({
      kind: 'expense',
      parentId: f.ids.food,
      name: 'Groceries',
      icon: 'shopping-cart',
      color: 'cat-1',
    });
    await expect(
      f.categories.create({
        kind: 'expense',
        parentId: f.ids.food,
        name: 'groceries',
        icon: 'shopping-cart',
        color: 'cat-1',
      }),
    ).rejects.toMatchObject({ reason: 'name-taken' });
    await expect(
      f.categories.create({
        kind: 'income',
        parentId: f.ids.food,
        name: 'Wrong',
        icon: 'gift',
        color: 'cat-1',
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(
      f.categories.create({ kind: 'expense', name: 'Bad icon', icon: 'rocket', color: 'cat-1' }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('protects categories used by transactions: reassign before delete', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 100,
      accountId: f.ids.sbi,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.gpay,
    });
    await expect(f.categories.delete(f.ids.transport)).rejects.toMatchObject({ reason: 'in-use' });
    await expect(f.categories.delete(f.ids.transport, f.ids.income)).rejects.toMatchObject({
      reason: 'invalid',
    });
    await f.categories.delete(f.ids.transport, f.ids.food);
    expect((await f.transactions.get(id))?.transaction.categoryId).toBe(f.ids.food);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('disabled categories are refused for new transactions but kept on old ones', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 100,
      accountId: f.ids.sbi,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.gpay,
    });
    await f.categories.setEnabled(f.ids.transport, false);
    await expect(
      f.transactions.create({
        type: 'expense',
        date: '2026-12-05',
        amount: 100,
        accountId: f.ids.sbi,
        categoryId: f.ids.transport,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'category' });
    await expect(
      f.transactions.update(id, {
        type: 'expense',
        date: '2026-12-05',
        amount: 90,
        accountId: f.ids.sbi,
        categoryId: f.ids.transport,
        paymentMethodId: f.ids.gpay,
      }),
    ).resolves.toBeUndefined();
  });

  it('reorders categories', async () => {
    const f = await createFinance();
    await f.categories.move(f.ids.transport, 'up');
    const names = (await f.categories.tree('expense')).map((c) => c.name);
    expect(names.indexOf('Transportation')).toBeLessThan(names.indexOf('Food & Dining'));
  });
});
