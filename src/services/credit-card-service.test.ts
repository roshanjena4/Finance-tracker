import { CreditCardService } from './credit-card-service';
import { balanceOf, createFinance, fund } from '@/test-utils/finance';

/** Money put into SBI before the card bills, so they can be paid from it. */
const FUNDS = 10_000_000;

async function setup(openingOwed = 0) {
  const f = await createFinance();
  await fund(f, f.ids.sbi, FUNDS);
  const card = await f.accounts.create({
    kind: 'credit_card',
    name: 'Example Card',
    bankName: 'Example Bank',
    accountType: 'credit_card',
    openingBalance: openingOwed,
    openingDate: '2026-10-01',
    creditLimit: 10_000_000,
    statementDay: 15,
    dueDay: 5,
    paymentSourceAccountId: f.ids.sbi,
  });
  const cards = new CreditCardService(f.db, f.platform.files);
  const cardMethod = (await f.methods.list()).find((m) => m.kind === 'credit_card')?.id ?? 0;
  const tree = await f.categories.tree();
  const cashbackCategory = tree.find((c) => c.name === 'Cashback & rewards')?.id ?? 0;
  const financial = tree.find((c) => c.name === 'Financial')?.id ?? 0;
  const spend = (date: string, amount: number) =>
    f.transactions.create({
      type: 'expense',
      date,
      amount,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    });
  const pay = (date: string, amount: number) =>
    f.transactions.create({
      type: 'card_payment',
      date,
      amount,
      accountId: f.ids.sbi,
      toAccountId: card,
      paymentMethodId: f.ids.bankTransfer,
    });
  return { f, card, cards, cardMethod, cashbackCategory, financial, spend, pay };
}

describe('credit cards', () => {
  it('a purchase raises the liability, records the expense once and leaves the bank alone (§7)', async () => {
    const { f, card, cards, spend } = await setup();
    await spend('2026-10-05', 200_000);
    const s = await cards.summary(card, '2026-10-10');
    expect(s).toMatchObject({
      creditLimit: 10_000_000,
      used: 200_000,
      available: 9_800_000,
      unbilled: 200_000,
      latest: null,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(FUNDS + 5_000_000);
    expect((await f.balances.periodTotals('2026-10-01', '2026-10-31')).expenses).toBe(200_000);
    expect((await f.balances.netWorth()).liabilities).toBe(200_000);
  });

  it('closes statements after the statement day: the statement holds what came before it', async () => {
    const { card, cards, spend } = await setup();
    await spend('2026-10-15', 100_000); // on the statement day: billed
    await spend('2026-10-16', 50_000); // after it: unbilled
    expect((await cards.summary(card, '2026-10-15')).latest).toBeNull(); // still open on the day
    const s = await cards.summary(card, '2026-10-17');
    expect(s.latest).toMatchObject({ totalDue: 100_000, paid: 0, remaining: 100_000, overdue: false });
    expect(s.latest?.statement).toMatchObject({
      periodStart: '2026-10-01',
      periodEnd: '2026-10-15',
      dueDate: '2026-11-05',
    });
    expect(s.unbilled).toBe(50_000);
    expect(await cards.syncStatements(card, '2026-10-17')).toBe(0); // idempotent
  });

  it('partial and full payments reduce what is due without creating an expense (§7)', async () => {
    const { f, card, cards, spend, pay } = await setup();
    await spend('2026-10-05', 200_000);
    await pay('2026-10-20', 50_000);
    let s = await cards.summary(card, '2026-10-21');
    expect(s.latest).toMatchObject({ totalDue: 200_000, paid: 50_000, remaining: 150_000 });
    expect(s.used).toBe(150_000);
    await pay('2026-10-25', 150_000);
    s = await cards.summary(card, '2026-10-26');
    expect(s.latest?.remaining).toBe(0);
    expect(s.used).toBe(0);
    expect(await balanceOf(f, f.ids.sbi)).toBe(FUNDS + 5_000_000 - 200_000);
    expect((await f.balances.periodTotals('2026-10-01', '2026-10-31')).expenses).toBe(200_000);
  });

  it('flags an unpaid statement after its due date', async () => {
    const { card, cards, spend } = await setup();
    await spend('2026-10-05', 100_000);
    expect((await cards.summary(card, '2026-11-05')).latest?.overdue).toBe(false);
    expect((await cards.summary(card, '2026-11-06')).latest?.overdue).toBe(true);
  });

  it('estimates the minimum due until the bank figure is entered at review', async () => {
    const { card, cards, spend, financial } = await setup();
    await spend('2026-10-05', 1_000_000);
    const before = await cards.summary(card, '2026-10-20');
    expect(before.latest).toMatchObject({ minimumDue: 50_000, minimumIsEstimate: true });
    const statementId = before.latest?.statement.id ?? 0;
    await cards.reviewStatement(
      statementId,
      { minimumDue: 60_000, charges: [{ chargeKind: 'annual_fee', amount: 49_900, categoryId: financial }] },
      '2026-10-20',
    );
    const after = await cards.summary(card, '2026-10-20');
    expect(after.latest).toMatchObject({ totalDue: 1_049_900, minimumDue: 60_000, minimumIsEstimate: false });
    expect(after.statementsToReview).toBe(0);
    await expect(
      cards.reviewStatement(statementId, { minimumDue: 1, charges: [] }, '2026-10-20'),
    ).rejects.toMatchObject({ reason: 'reviewed' });
  });

  it('a failed review changes nothing', async () => {
    const { f, card, cards, spend, financial } = await setup();
    await spend('2026-10-05', 100_000);
    const s = await cards.summary(card, '2026-10-20');
    await expect(
      cards.reviewStatement(
        s.latest?.statement.id ?? 0,
        {
          minimumDue: 999_999_999,
          charges: [{ chargeKind: 'late_fee', amount: 50_000, categoryId: financial }],
        },
        '2026-10-20',
      ),
    ).rejects.toMatchObject({ reason: 'invalid' });
    expect((await f.transactions.list({ type: 'card_charge' })).length).toBe(0);
    expect((await cards.summary(card, '2026-10-20')).statementsToReview).toBe(1);
  });

  it('cashback reduces what is owed and counts as income; refunds to the card reduce the expense', async () => {
    const { f, card, cards, spend, cardMethod, cashbackCategory } = await setup();
    const purchase = await spend('2026-10-05', 300_000);
    await f.transactions.create({
      type: 'cashback',
      date: '2026-10-06',
      amount: 5_000,
      accountId: card,
      categoryId: cashbackCategory,
      paymentMethodId: cardMethod,
    });
    await f.transactions.create({
      type: 'refund',
      date: '2026-10-07',
      amount: 100_000,
      accountId: card,
      refundOfId: purchase,
      paymentMethodId: cardMethod,
    });
    expect((await cards.summary(card, '2026-10-10')).used).toBe(195_000);
    expect(await f.balances.periodTotals('2026-10-01', '2026-10-31')).toMatchObject({
      income: 5_000,
      expenses: 200_000,
    });
  });

  it('an EMI keeps the purchase as one expense and bills it in instalments', async () => {
    const { f, card, cards, spend, financial } = await setup();
    const purchase = await spend('2026-10-05', 1_200_000);
    await cards.createEmiPlan({
      cardId: card,
      description: 'Example Phone',
      principal: 1_200_000,
      months: 3,
      annualRateBps: 1500,
      gstRateBps: 1800,
      firstStatementDate: '2026-10-15',
      purchaseTransactionId: purchase,
    });
    let s = await cards.summary(card, '2026-10-16');
    // Only the first instalment's principal is billed; the rest waits for later statements.
    expect(s.latest?.totalDue).toBe(395_041);
    expect(s.emiUnbilled).toBe(1_200_000 - 395_041);
    expect(s.used).toBe(1_200_000);
    await cards.reviewStatement(
      s.latest?.statement.id ?? 0,
      { minimumDue: 395_041, charges: [], emiCategoryId: financial },
      '2026-10-16',
    );
    s = await cards.summary(card, '2026-10-16');
    expect(s.latest?.totalDue).toBe(395_041 + 15_000 + 2_700); // interest and GST posted with the statement
    expect((await f.balances.periodTotals('2026-10-01', '2026-10-31')).expenses).toBe(1_200_000 + 17_700);
    const plans = await cards.emiPlans(card, '2026-10-16');
    await expect(cards.deleteEmiPlan(plans[0]?.plan.id ?? 0)).rejects.toMatchObject({ reason: 'billed' });
  });

  it('an outstanding balance at the start is owed and billed on the first statement', async () => {
    const { card, cards } = await setup(250_000);
    const s = await cards.summary(card, '2026-10-16');
    expect(s.used).toBe(250_000);
    expect(s.latest?.totalDue).toBe(250_000);
  });

  it('keeps cards and bank accounts in their roles', async () => {
    const { f, card, cardMethod } = await setup();
    await expect(
      f.transactions.create({
        type: 'income',
        date: '2026-10-05',
        amount: 100,
        accountId: card,
        categoryId: f.ids.income,
        paymentMethodId: cardMethod,
      }),
    ).rejects.toMatchObject({ reason: 'account-kind' });
    await expect(
      f.transactions.create({
        type: 'transfer',
        date: '2026-10-05',
        amount: 100,
        accountId: f.ids.sbi,
        toAccountId: card,
        paymentMethodId: f.ids.bankTransfer,
      }),
    ).rejects.toMatchObject({ reason: 'account-kind' });
    await expect(
      f.transactions.create({
        type: 'card_payment',
        date: '2026-10-05',
        amount: 100,
        accountId: card,
        toAccountId: card,
        paymentMethodId: cardMethod,
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(
      f.transactions.create({
        type: 'expense',
        date: '2026-10-05',
        amount: 100,
        accountId: card,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      }),
    ).rejects.toMatchObject({ reason: 'account-kind' });
  });

  it('tracks reward points', async () => {
    const { card, cards } = await setup();
    await cards.addRewardPoints({ cardId: card, date: '2026-10-20', points: 500, note: 'October' });
    await cards.addRewardPoints({ cardId: card, date: '2026-10-25', points: -200, note: 'Redeemed' });
    expect((await cards.rewards(card)).balance).toBe(300);
    await expect(
      cards.addRewardPoints({ cardId: card, date: '2026-10-25', points: 0 }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('the ledger stays balanced through it all', async () => {
    const { f, card, cards, spend, pay, financial } = await setup(10_000);
    await spend('2026-10-05', 100_000);
    await pay('2026-10-20', 40_000);
    const s = await cards.summary(card, '2026-10-21');
    await cards.reviewStatement(
      s.latest?.statement.id ?? 0,
      { minimumDue: 10_000, charges: [{ chargeKind: 'interest', amount: 1_234, categoryId: financial }] },
      '2026-10-21',
    );
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });
});
