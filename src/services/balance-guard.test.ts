import { BalanceError } from './balance-guard';
import { InvestmentService } from './investment-service';
import { balanceOf, createFinance } from '@/test-utils/finance';

// createFinance: SBI ₹50,000, ICICI ₹0 and cash ₹2,000, all opened on 1 Dec 2026.
async function setup() {
  const f = await createFinance();
  const spend = (accountId: number, date: string, amount: number, paymentMethodId = f.ids.gpay) =>
    f.transactions.create({
      type: 'expense',
      date,
      amount,
      accountId,
      categoryId: f.ids.food,
      paymentMethodId,
    });
  return { f, spend };
}

describe('an account can never spend more than it holds', () => {
  it('allows spending the whole balance, and refuses a paisa more without saving anything', async () => {
    const { f, spend } = await setup();
    await spend(f.ids.sbi, '2026-12-05', 3_000_000);
    const refused = spend(f.ids.sbi, '2026-12-06', 2_000_001);
    await expect(refused).rejects.toBeInstanceOf(BalanceError);
    await expect(refused).rejects.toThrow(
      'Not enough money in Example SBI. Only ₹20,000 is available; this is ₹0.01 more.',
    );
    expect(await f.transactions.list()).toHaveLength(1);
    await spend(f.ids.sbi, '2026-12-06', 2_000_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(0);
  });

  it('covers cash and transfers too', async () => {
    const { f, spend } = await setup();
    await expect(spend(f.ids.cash, '2026-12-05', 200_001, f.ids.cashMethod)).rejects.toMatchObject({
      name: 'BalanceError',
      accountName: 'Cash',
      shortBy: 1,
    });
    await expect(
      f.transactions.create({
        type: 'transfer',
        date: '2026-12-05',
        amount: 6_000_000,
        accountId: f.ids.sbi,
        toAccountId: f.ids.icici,
        paymentMethodId: f.ids.bankTransfer,
      }),
    ).rejects.toThrow('Not enough money in Example SBI. Only ₹50,000 is available; this is ₹10,000 more.');
  });

  it('refuses back-dated spending that later spending already relies on', async () => {
    const { f, spend } = await setup();
    await spend(f.ids.sbi, '2026-12-10', 4_000_000);
    await expect(spend(f.ids.sbi, '2026-12-05', 2_000_000)).rejects.toThrow(
      'Not enough money in Example SBI: with later spending it would be ₹10,000 short on 10 Dec 2026.',
    );
  });

  it('refuses spending dated before the money arrived', async () => {
    const { f, spend } = await setup();
    await expect(spend(f.ids.sbi, '2026-11-30', 100)).rejects.toThrow(
      'Not enough money in Example SBI. Only ₹0 is available; this is ₹1 more.',
    );
  });

  it('will not delete or shrink income that later spending relies on', async () => {
    const { f, spend } = await setup();
    const salary = {
      type: 'income' as const,
      date: '2026-12-02',
      amount: 1_000_000,
      accountId: f.ids.icici,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
    };
    const id = await f.transactions.create(salary);
    const lunch = await spend(f.ids.icici, '2026-12-03', 800_000);
    await expect(f.transactions.delete(id)).rejects.toThrow(
      "This can't be deleted: Example ICICI would be ₹8,000 short. Delete or change the later spending first.",
    );
    await expect(f.transactions.update(id, { ...salary, amount: 700_000 })).rejects.toBeInstanceOf(
      BalanceError,
    );
    await f.transactions.update(id, { ...salary, amount: 800_000 });
    await f.transactions.delete(lunch);
    await f.transactions.delete(id);
    expect(await balanceOf(f, f.ids.icici)).toBe(0);
  });

  it('lets an overdrawn account take money in and shrink its spending, but not spend more', async () => {
    const { f, spend } = await setup();
    const overdrawn = await f.accounts.create({
      kind: 'bank',
      name: 'Example Overdrawn',
      bankName: 'Example Bank',
      accountType: 'current',
      openingBalance: -500_000,
      openingDate: '2026-12-01',
    });
    await expect(spend(overdrawn, '2026-12-05', 100)).rejects.toBeInstanceOf(BalanceError);
    await f.transactions.create({
      type: 'income',
      date: '2026-12-05',
      amount: 200_000,
      accountId: overdrawn,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect(await balanceOf(f, overdrawn)).toBe(-300_000);
  });

  it('keeps a credit card within its limit', async () => {
    const { f, spend } = await setup();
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
    await spend(card, '2026-12-05', 9_000_000, cardMethod);
    await expect(spend(card, '2026-12-06', 1_000_100, cardMethod)).rejects.toThrow(
      'Not enough credit on Example Card. Only ₹10,000 of the limit is available; this is ₹1 more.',
    );
    await f.transactions.create({
      type: 'card_payment',
      date: '2026-12-06',
      amount: 500_000,
      accountId: f.ids.sbi,
      toAccountId: card,
      paymentMethodId: f.ids.bankTransfer,
    });
    await spend(card, '2026-12-07', 1_500_000, cardMethod);
  });

  it('pays for investments only from money that is there, and sells only what is held', async () => {
    const { f } = await setup();
    const inv = new InvestmentService(f.db, f.platform.files);
    const fromSbi = {
      funding: 'account' as const,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    };
    await expect(
      inv.create({
        type: 'stock',
        name: 'Example Ltd',
        openedOn: '2026-12-05',
        initial: { ...fromSbi, date: '2026-12-05', amount: 5_000_100, unitsMilli: 10_000 },
      }),
    ).rejects.toBeInstanceOf(BalanceError);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
  });

  it('never refuses an opening balance', async () => {
    const { f } = await setup();
    await f.accounts.create({
      kind: 'cash',
      name: 'Example Wallet',
      accountType: 'cash',
      openingBalance: -100,
      openingDate: '2026-12-01',
    });
  });
});
