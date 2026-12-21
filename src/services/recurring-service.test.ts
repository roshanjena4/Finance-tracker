import { BudgetService } from './budget-service';
import { RecurringService, type RecurringRuleInput } from './recurring-service';
import { balanceOf, createFinance, fund } from '@/test-utils/finance';

async function setup() {
  const f = await createFinance();
  const recurring = new RecurringService(f.db, f.platform.files);
  const rent = (overrides: Partial<RecurringRuleInput> = {}): RecurringRuleInput => ({
    name: 'Room rent',
    type: 'expense',
    amount: 1_500_000,
    accountId: f.ids.sbi,
    toAccountId: null,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.bankTransfer,
    frequency: 'monthly',
    every: 1,
    startDate: '2026-09-05',
    endDate: null,
    ...overrides,
  });
  return { f, recurring, rent };
}

describe('RecurringService', () => {
  it('creates every missed date once, and nothing twice however often it runs', async () => {
    const { recurring, rent } = await setup();
    await recurring.create(rent());
    expect(await recurring.generate('2026-12-14')).toBe(4);
    expect(await recurring.generate('2026-12-14')).toBe(0);
    expect((await recurring.pendingList()).map((p) => p.dueDate)).toEqual([
      '2026-09-05',
      '2026-10-05',
      '2026-11-05',
      '2026-12-05',
    ]);
    expect(await recurring.generate('2027-01-05')).toBe(1);
    expect(await recurring.pendingCount()).toBe(5);
  });

  it('never duplicates even if the cursor is lost (as if the app stopped mid-way)', async () => {
    const { f, recurring, rent } = await setup();
    const id = await recurring.create(rent());
    await recurring.generate('2026-12-14');
    await f.db.run('UPDATE recurring_rules SET next_index = 0 WHERE id = ?', [id]);
    expect(await recurring.generate('2026-12-14')).toBe(0);
    expect(await recurring.pendingCount()).toBe(4);
  });

  it('pending entries change no balance, total or budget until confirmed', async () => {
    const { f, recurring, rent } = await setup();
    const budgets = new BudgetService(f.db);
    await budgets.saveMonth('2026-12', {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 2_000_000, warningPercent: 80 }],
    });
    await recurring.create(rent({ startDate: '2026-12-05' }));
    await recurring.generate('2026-12-14');
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).expenses).toBe(0);
    expect((await budgets.overview('2026-12')).categories[0]?.status.spent).toBe(0);
    expect(await f.balances.trialBalanceDifference()).toBe(0);

    const [pending] = await recurring.pendingList();
    if (!pending) throw new Error('missing');
    const txId = await recurring.confirm(pending.id);
    expect(await balanceOf(f, f.ids.sbi)).toBe(3_500_000);
    expect((await budgets.overview('2026-12')).categories[0]?.status.spent).toBe(1_500_000);
    const detail = await f.transactions.get(txId);
    expect(detail?.transaction).toMatchObject({
      date: '2026-12-05',
      amount: 1_500_000,
      description: 'Room rent',
    });
    await expect(recurring.confirm(pending.id)).rejects.toMatchObject({ reason: 'not-pending' });
    expect(await recurring.pendingCount()).toBe(0);
  });

  it('confirms an edited version, skips, and clears a backlog', async () => {
    const { f, recurring, rent } = await setup();
    await fund(f, f.ids.sbi, 5_000_000);
    await recurring.create(rent());
    await recurring.generate('2026-12-14');
    const [first, second] = await recurring.pendingList();
    if (!first || !second) throw new Error('missing');
    const { input } = await recurring.draft(first.id);
    await recurring.confirm(first.id, { ...input, amount: 1_450_000 });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 + 5_000_000 - 1_450_000);
    await recurring.skip(second.id);
    await expect(recurring.skip(second.id)).rejects.toMatchObject({ reason: 'not-pending' });
    expect(await recurring.skipBefore('2026-12-01')).toBe(1);
    expect((await recurring.pendingList()).map((p) => p.dueDate)).toEqual(['2026-12-05']);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 + 5_000_000 - 1_450_000);
  });

  it('confirms with a different amount when only part came in, keeping the rule as it is', async () => {
    const { f, recurring, rent } = await setup();
    const id = await recurring.create(
      rent({ type: 'income', categoryId: f.ids.income, startDate: '2026-12-05', name: 'Room rent received' }),
    );
    await recurring.generate('2026-12-14');
    const [pending] = await recurring.pendingList();
    if (!pending) throw new Error('missing');
    await expect(recurring.confirmAmount(pending.id, 0)).rejects.toMatchObject({ reason: 'invalid' });
    await recurring.confirmAmount(pending.id, 1_000_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 + 1_000_000);
    expect((await recurring.get(id))?.rule.amount).toBe(1_500_000);
    await expect(recurring.confirmAmount(pending.id, 1_000_000)).rejects.toMatchObject({
      reason: 'not-pending',
    });
  });

  it('a failed confirmation leaves the entry waiting and records nothing', async () => {
    const { f, recurring, rent } = await setup();
    await recurring.create(rent({ startDate: '2026-12-05' }));
    await recurring.generate('2026-12-14');
    const [pending] = await recurring.pendingList();
    if (!pending) throw new Error('missing');
    await f.accounts.setActive(f.ids.sbi, false);
    await expect(recurring.confirm(pending.id)).rejects.toMatchObject({ name: 'TransactionError' });
    expect(await recurring.pendingCount()).toBe(1);
    expect(await f.transactions.list()).toHaveLength(0);
  });

  it('turning a rule off stops new entries; on again resumes from today', async () => {
    const { recurring, rent } = await setup();
    const id = await recurring.create(rent({ startDate: '2026-12-05' }));
    await recurring.setEnabled(id, false, '2026-12-14');
    expect(await recurring.generate('2027-03-14')).toBe(0);
    await recurring.setEnabled(id, true, '2027-03-14');
    expect((await recurring.get(id))?.rule.nextDue).toBe('2027-04-05');
    expect(await recurring.generate('2027-04-05')).toBe(1);
  });

  it('a changed schedule continues after the last date already created', async () => {
    const { recurring, rent } = await setup();
    const id = await recurring.create(rent({ startDate: '2026-11-05' }));
    await recurring.generate('2026-12-14');
    await recurring.update(id, rent({ startDate: '2026-11-01', frequency: 'weekly' }));
    expect((await recurring.get(id))?.rule.nextDue).toBe('2026-12-06');
    expect(await recurring.generate('2026-12-14')).toBe(2);
    expect((await recurring.pendingList()).map((p) => p.dueDate)).toEqual([
      '2026-11-05',
      '2026-12-05',
      '2026-12-06',
      '2026-12-13',
    ]);
  });

  it('deleting a rule removes waiting entries and keeps confirmed transactions', async () => {
    const { f, recurring, rent } = await setup();
    const id = await recurring.create(rent({ startDate: '2026-12-05' }));
    await recurring.generate('2026-12-14');
    const [first] = await recurring.pendingList();
    if (!first) throw new Error('missing');
    await recurring.confirm(first.id);
    await recurring.delete(id);
    expect(await recurring.pendingCount()).toBe(0);
    expect(await f.transactions.list()).toHaveLength(1);
  });

  it('supports income, transfers and card bills, and validates the template', async () => {
    const { f, recurring, rent } = await setup();
    await recurring.create(
      rent({ name: 'Salary', type: 'income', accountId: f.ids.icici, categoryId: f.ids.income }),
    );
    await recurring.create(
      rent({ name: 'Savings', type: 'transfer', toAccountId: f.ids.icici, categoryId: null }),
    );
    await expect(
      recurring.create(rent({ type: 'transfer', toAccountId: null, categoryId: null })),
    ).rejects.toMatchObject({ reason: 'account' });
    await expect(recurring.create(rent({ categoryId: f.ids.income }))).rejects.toMatchObject({
      reason: 'category',
    });
    await expect(recurring.create(rent({ paymentMethodId: f.ids.cashMethod }))).rejects.toMatchObject({
      reason: 'payment-method',
    });
    await expect(recurring.create(rent({ every: 0 }))).rejects.toMatchObject({ reason: 'invalid' });
    await expect(recurring.create(rent({ endDate: '2026-01-01' }))).rejects.toMatchObject({
      reason: 'invalid',
    });
    await expect(recurring.create(rent({ name: ' ' }))).rejects.toMatchObject({ reason: 'invalid' });
    expect((await recurring.list()).map((r) => r.name)).toEqual(['Salary', 'Savings']);
  });
});
