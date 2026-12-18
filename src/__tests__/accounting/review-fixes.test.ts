import { BudgetService } from '@/services/budget-service';
import { CreditCardService } from '@/services/credit-card-service';
import { InvestmentService } from '@/services/investment-service';
import { ReportService } from '@/services/report-service';
import { createFinance } from '@/test-utils/finance';

/** Regression tests for the calculation issues found in the Phase 10 review. */
describe('Phase 10 review fixes', () => {
  it('a card purchase on an EMI plan cannot be deleted or re-priced while the plan exists', async () => {
    const f = await createFinance();
    const card = await f.accounts.create({
      kind: 'credit_card',
      name: 'Example Card',
      bankName: 'Example Bank',
      accountType: 'credit_card',
      openingBalance: 0,
      openingDate: '2026-01-01',
      creditLimit: 10_000_000,
      statementDay: 15,
      dueDay: 5,
      paymentSourceAccountId: f.ids.sbi,
    });
    const cardMethod = (await f.methods.list()).find((m) => m.kind === 'credit_card')?.id ?? 0;
    const input = {
      type: 'expense' as const,
      date: '2026-01-10',
      amount: 1_200_000,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    };
    const purchase = await f.transactions.create(input);
    const cards = new CreditCardService(f.db, f.platform.files);
    const plan = await cards.createEmiPlan({
      cardId: card,
      description: 'Phone',
      principal: 1_200_000,
      months: 12,
      annualRateBps: 0,
      gstRateBps: 0,
      firstStatementDate: '2026-01-15',
      purchaseTransactionId: purchase,
    });
    await expect(f.transactions.delete(purchase)).rejects.toMatchObject({ reason: 'has-emi' });
    await expect(f.transactions.update(purchase, { ...input, amount: 100_000 })).rejects.toMatchObject({
      reason: 'has-emi',
    });
    await f.transactions.update(purchase, { ...input, description: 'New phone' }); // details may change
    await cards.deleteEmiPlan(plan);
    await f.transactions.delete(purchase);
    expect((await cards.summary(card, '2026-02-01')).used).toBe(0);
  });

  it('a refund follows its expense into a new category', async () => {
    const f = await createFinance();
    const base = {
      type: 'expense' as const,
      date: '2026-12-03',
      amount: 100_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.gpay,
    };
    const expense = await f.transactions.create({ ...base, categoryId: f.ids.food });
    await f.transactions.create({
      type: 'refund',
      date: '2026-12-04',
      amount: 30_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.gpay,
      refundOfId: expense,
    });
    await f.transactions.update(expense, { ...base, categoryId: f.ids.transport });
    await new BudgetService(f.db).saveMonth('2026-12', {
      overall: null,
      categories: [
        { categoryId: f.ids.food, amount: 100, warningPercent: 80 },
        { categoryId: f.ids.transport, amount: 100, warningPercent: 80 },
      ],
    });
    const lines = (await new BudgetService(f.db).overview('2026-12')).categories;
    expect(lines.map((l) => [l.name, l.status.spent])).toEqual([
      ['Food & Dining', 0],
      ['Transportation', 70_000],
    ]);
  });

  it('investment events cannot be dated before the holding opened, so past balance sheets stay whole', async () => {
    const f = await createFinance();
    const inv = new InvestmentService(f.db, f.platform.files);
    const ppf = await inv.create({ type: 'ppf', name: 'Example PPF', openedOn: '2026-12-14', initial: null });
    await expect(
      inv.record(ppf, {
        action: 'buy',
        date: '2026-12-01',
        amount: 5_000_000,
        accountId: f.ids.sbi,
        paymentMethodId: f.ids.bankTransfer,
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    const reports = new ReportService(f.db, f.platform.files);
    expect((await reports.balanceSheet('2026-12-10')).netWorth).toBe(
      (await f.balances.netWorth('2026-12-10')).netWorth,
    );
  });

  it('a sale is checked against the holding on its date, and money in cannot be deleted under a later sale', async () => {
    const f = await createFinance('2025-12-01');
    const inv = new InvestmentService(f.db, f.platform.files);
    const fromSbi = { accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer };
    const stock = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: '2026-01-01',
      initial: { funding: 'account', ...fromSbi, date: '2026-01-01', amount: 100_000, unitsMilli: 10_000 },
    });
    await inv.record(stock, {
      action: 'buy',
      date: '2026-03-01',
      amount: 200_000,
      unitsMilli: 10_000,
      ...fromSbi,
    });
    // 20 units were not held on 1 Feb.
    await expect(
      inv.record(stock, {
        action: 'sell',
        date: '2026-02-01',
        amount: 250_000,
        unitsMilli: 20_000,
        ...fromSbi,
      }),
    ).rejects.toMatchObject({ reason: 'order' });
    const sale = await inv.record(stock, {
      action: 'sell',
      date: '2026-04-01',
      amount: 80_000,
      unitsMilli: 5_000,
      gain: 20_000,
      ...fromSbi,
    });
    const buys = (await inv.events(stock)).filter((e) => e.investmentAction === 'buy');
    const march = buys.find((e) => e.date === '2026-03-01');
    if (!march) throw new Error('missing');
    await expect(inv.deleteEvent(march.id)).rejects.toMatchObject({ reason: 'order' });
    await inv.deleteEvent(sale);
    await inv.deleteEvent(march.id);
    expect(await inv.holding(stock)).toMatchObject({ unitsMilli: 10_000, book: 100_000 });
  });
});
