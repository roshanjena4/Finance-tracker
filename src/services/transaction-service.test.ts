import { utf8 } from '@/infrastructure/crypto/bytes';
import { balanceOf, createFinance } from '@/test-utils/finance';

const D = '2026-12-05';

describe('TransactionService', () => {
  it('records income and expenses against the right account (UPI changes the linked bank)', async () => {
    const f = await createFinance();
    await f.transactions.create({
      type: 'income',
      date: D,
      amount: 4_000_000,
      accountId: f.ids.icici,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
      description: 'Salary',
    });
    await f.transactions.create({
      type: 'expense',
      date: D,
      amount: 50_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Example Kitchen',
    });
    expect(await balanceOf(f, f.ids.icici)).toBe(4_000_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 - 50_000);
    expect(await f.balances.periodTotals('2026-12-01', '2026-12-31')).toMatchObject({
      income: 4_000_000,
      expenses: 50_000,
    });
  });

  it('refuses a payment method that does not fit the account', async () => {
    const f = await createFinance();
    await expect(
      f.transactions.create({
        type: 'expense',
        date: D,
        amount: 100,
        accountId: f.ids.cash,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'account-kind' });
    await expect(
      f.transactions.create({
        type: 'expense',
        date: D,
        amount: 100,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.cashMethod,
      }),
    ).rejects.toMatchObject({ reason: 'account-kind' });
  });

  it('refuses a category of the wrong kind', async () => {
    const f = await createFinance();
    await expect(
      f.transactions.create({
        type: 'expense',
        date: D,
        amount: 100,
        accountId: f.ids.sbi,
        categoryId: f.ids.income,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'category' });
  });

  it('transfers between accounts without income or expense', async () => {
    const f = await createFinance();
    await f.transactions.create({
      type: 'transfer',
      date: D,
      amount: 500_000,
      accountId: f.ids.sbi,
      toAccountId: f.ids.icici,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_500_000);
    expect(await balanceOf(f, f.ids.icici)).toBe(500_000);
    expect(await f.balances.periodTotals(D, D)).toMatchObject({ income: 0, expenses: 0 });
  });

  it('records a shared bill: full outflow, personal expense, and a receivable per person', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'shared_expense',
      date: D,
      amount: 300_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      shares: [{ personName: 'Example Friend', amount: 100_000 }],
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 - 300_000);
    expect((await f.balances.periodTotals(D, D)).expenses).toBe(200_000);
    const detail = await f.transactions.get(id);
    expect(detail?.participants).toEqual([
      expect.objectContaining({ name: 'Example Friend', amount: 100_000 }),
    ]);
    // The same person is reused, case-insensitively.
    await f.transactions.create({
      type: 'shared_expense',
      date: D,
      amount: 1_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      shares: [{ personName: 'example friend', amount: 500 }],
    });
    expect(await f.db.query('SELECT COUNT(*) AS n FROM people')).toEqual([{ n: 1 }]);
    const net = await f.balances.netWorth();
    expect(net.assets).toBe(5_000_000 + 200_000 - 301_000 + 100_500);
  });

  it('refunds reduce the expense, take its category, and cannot exceed what is left', async () => {
    const f = await createFinance();
    const expense = await f.transactions.create({
      type: 'expense',
      date: D,
      amount: 80_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    const refund = await f.transactions.create({
      type: 'refund',
      date: '2026-12-08',
      amount: 30_000,
      accountId: f.ids.sbi,
      refundOfId: expense,
      paymentMethodId: f.ids.gpay,
    });
    expect((await f.transactions.get(refund))?.transaction.categoryId).toBe(f.ids.food);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).expenses).toBe(50_000);
    await expect(
      f.transactions.create({
        type: 'refund',
        date: '2026-12-09',
        amount: 50_001,
        accountId: f.ids.sbi,
        refundOfId: expense,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'refund-too-large' });
    await expect(f.transactions.delete(expense)).rejects.toMatchObject({ reason: 'has-refunds' });
    await f.transactions.delete(refund);
    await f.transactions.delete(expense);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
  });

  it('edits by replacing the ledger entry, keeping one transaction record', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: D,
      amount: 50_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    const before = await f.transactions.get(id);
    await f.transactions.update(id, {
      type: 'expense',
      date: D,
      amount: 45_000,
      accountId: f.ids.cash,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.cashMethod,
    });
    const after = await f.transactions.get(id);
    expect(after?.transaction).toMatchObject({
      amount: 45_000,
      accountId: f.ids.cash,
      categoryId: f.ids.transport,
    });
    expect(after?.transaction.journalEntryId).not.toBe(before?.transaction.journalEntryId);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    expect(await balanceOf(f, f.ids.cash)).toBe(200_000 - 45_000);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('deleting reverses on the original date and hides the transaction from the list', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: '2026-12-03',
      amount: 50_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    await f.transactions.delete(id);
    expect(await f.balances.periodTotals('2026-12-01', '2026-12-31')).toMatchObject({
      income: 0,
      expenses: 0,
    });
    expect(await f.transactions.list()).toHaveLength(0);
    expect((await f.transactions.get(id))?.transaction.status).toBe('deleted');
    await expect(
      f.transactions.update(id, {
        type: 'expense',
        date: D,
        amount: 1,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'deleted' });
  });

  it('a failed save writes nothing', async () => {
    const f = await createFinance();
    await expect(
      f.transactions.create({
        type: 'shared_expense',
        date: D,
        amount: 1_000,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
        shares: [
          { personName: 'A', amount: 600 },
          { personName: 'B', amount: 600 },
        ],
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    expect(
      await f.db.query('SELECT COUNT(*) AS n FROM journal_entries WHERE kind = ?', ['shared_expense']),
    ).toEqual([{ n: 0 }]);
    expect(await f.db.query('SELECT COUNT(*) AS n FROM people')).toEqual([{ n: 0 }]);
  });

  it('searches and filters', async () => {
    const f = await createFinance();
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-02',
      amount: 100,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      merchant: 'Example Kitchen',
    });
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-04',
      amount: 200,
      accountId: f.ids.cash,
      categoryId: f.ids.transport,
      paymentMethodId: f.ids.cashMethod,
      description: 'Auto 50% off',
    });
    await f.transactions.create({
      type: 'transfer',
      date: '2026-12-06',
      amount: 300,
      accountId: f.ids.sbi,
      toAccountId: f.ids.icici,
      paymentMethodId: f.ids.bankTransfer,
    });

    expect((await f.transactions.list()).map((t) => t.amount)).toEqual([300, 200, 100]);
    expect((await f.transactions.list({ search: 'kitchen' })).map((t) => t.amount)).toEqual([100]);
    expect((await f.transactions.list({ search: '50%' })).map((t) => t.amount)).toEqual([200]);
    expect((await f.transactions.list({ accountId: f.ids.icici })).map((t) => t.amount)).toEqual([300]);
    expect((await f.transactions.list({ categoryId: f.ids.transport })).map((t) => t.amount)).toEqual([200]);
    expect((await f.transactions.list({ paymentMethodId: f.ids.gpay })).map((t) => t.amount)).toEqual([100]);
    expect((await f.transactions.list({ type: 'transfer' })).map((t) => t.amount)).toEqual([300]);
    expect(
      (await f.transactions.list({ from: '2026-12-03', to: '2026-12-05' })).map((t) => t.amount),
    ).toEqual([200]);
  });

  it('filters by a main category include its subcategories', async () => {
    const f = await createFinance();
    const sub = await f.categories.create({
      kind: 'expense',
      parentId: f.ids.food,
      name: 'Groceries',
      icon: 'shopping-cart',
      color: 'cat-1',
    });
    await f.transactions.create({
      type: 'expense',
      date: D,
      amount: 700,
      accountId: f.ids.sbi,
      categoryId: sub,
      paymentMethodId: f.ids.gpay,
    });
    expect((await f.transactions.list({ categoryId: f.ids.food })).map((t) => t.categoryName)).toEqual([
      'Groceries',
    ]);
  });

  it('attaches encrypted receipts and removes them', async () => {
    const f = await createFinance();
    const id = await f.transactions.create({
      type: 'expense',
      date: D,
      amount: 100,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    const record = await f.transactions.attach(id, utf8('%PDF receipt'), 'application/pdf');
    expect((await f.transactions.get(id))?.attachments.map((a) => a.id)).toEqual([record.id]);
    expect(new TextDecoder().decode((await f.transactions.readAttachment(record.id)).data)).toBe(
      '%PDF receipt',
    );
    await f.transactions.removeAttachment(id, record.id);
    expect((await f.transactions.get(id))?.attachments).toEqual([]);
    expect(await f.platform.files.exists(record.storageName)).toBe(false);
  });
});
