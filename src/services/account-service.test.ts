import { createFinance, balanceOf } from '@/test-utils/finance';

describe('AccountService', () => {
  it('creates accounts whose opening balance comes from the ledger', async () => {
    const f = await createFinance();
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    expect(await balanceOf(f, f.ids.icici)).toBe(0);
    expect((await f.accounts.get(f.ids.icici))?.openingEntryId).toBeNull();
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('rejects duplicate names and a bank account without a bank', async () => {
    const f = await createFinance();
    await expect(
      f.accounts.create({
        kind: 'cash',
        name: '  cash ',
        accountType: 'cash',
        openingBalance: 0,
        openingDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ reason: 'name-taken' });
    await expect(
      f.accounts.create({
        kind: 'bank',
        name: 'Other bank',
        accountType: 'savings',
        openingBalance: 0,
        openingDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('changing the opening balance replaces its ledger entry; setting it to zero reverses it', async () => {
    const f = await createFinance();
    const base = {
      name: 'Example SBI',
      bankName: 'SBI',
      accountType: 'savings' as const,
      openingDate: '2026-12-01',
    };
    await f.accounts.update(f.ids.sbi, { ...base, openingBalance: 6_000_000 });
    expect(await balanceOf(f, f.ids.sbi)).toBe(6_000_000);
    await f.accounts.update(f.ids.sbi, { ...base, openingBalance: 0 });
    expect(await balanceOf(f, f.ids.sbi)).toBe(0);
    await f.accounts.update(f.ids.sbi, { ...base, openingBalance: -10_000 });
    expect(await balanceOf(f, f.ids.sbi)).toBe(-10_000);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('archived accounts keep their balance and refuse new transactions', async () => {
    const f = await createFinance();
    await f.accounts.setActive(f.ids.cash, false);
    expect(await balanceOf(f, f.ids.cash)).toBe(200_000);
    await expect(
      f.transactions.create({
        type: 'expense',
        date: '2026-12-02',
        amount: 100,
        accountId: f.ids.cash,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.cashMethod,
      }),
    ).rejects.toMatchObject({ reason: 'inactive-account' });
    await f.accounts.setActive(f.ids.cash, true);
    await expect(
      f.transactions.create({
        type: 'expense',
        date: '2026-12-02',
        amount: 100,
        accountId: f.ids.cash,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.cashMethod,
      }),
    ).resolves.toBeGreaterThan(0);
  });
});
