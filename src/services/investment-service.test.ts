import { InvestmentService } from './investment-service';
import { IpoService, blockedAmount } from './ipo-service';
import { NetWorthService } from './net-worth-service';
import { PeopleService } from './people-service';
import { balanceOf, createFinance, fund } from '@/test-utils/finance';

const D = '2026-12-05';

async function setup() {
  const f = await createFinance();
  const inv = new InvestmentService(f.db, f.platform.files);
  const ipo = new IpoService(f.db, f.platform.files);
  const people = new PeopleService(f.db);
  const net = new NetWorthService(f.db, f.platform.files);
  const tree = await f.categories.tree();
  const income = tree.find((c) => c.name === 'Income')?.id ?? 0;
  const financial = tree.find((c) => c.name === 'Financial')?.id ?? 0;
  const fromSbi = { funding: 'account' as const, accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer };
  return { f, inv, ipo, people, net, income, financial, fromSbi };
}

describe('stocks and mutual funds', () => {
  it('a purchase moves money from the bank into the holding; a price update changes value, not income', async () => {
    const { f, inv, net, fromSbi } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_000_000);
    expect(await inv.holding(id)).toMatchObject({
      book: 1_000_000,
      unitsMilli: 10_000,
      value: 1_000_000,
      unrealized: 0,
    });

    await inv.updatePrice(id, '2026-12-10', 12_000_000); // ₹1,200 a share
    expect(await inv.holding(id)).toMatchObject({ value: 1_200_000, unrealized: 200_000 });
    expect((await net.netWorth()).unrealized).toBe(200_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).income).toBe(0);
  });

  it('a partial sale uses the profit entered; gains stay out of income', async () => {
    const { f, inv, fromSbi } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    await inv.record(id, {
      action: 'sell',
      date: '2026-12-20',
      amount: 600_000,
      unitsMilli: 4_000,
      gain: 200_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect(await inv.holding(id)).toMatchObject({ book: 600_000, unitsMilli: 6_000, realized: 200_000 });
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_600_000);
    expect(await f.balances.periodTotals('2026-12-01', '2026-12-31')).toMatchObject({
      income: 0,
      gains: 200_000,
    });
  });

  it('selling everything closes the holding and the profit is whatever is left after its cost', async () => {
    const { f, inv, fromSbi } = await setup();
    const id = await inv.create({
      type: 'mutual_fund',
      name: 'Example Fund',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 500_000, unitsMilli: 12_345 },
    });
    await inv.record(id, {
      action: 'sell',
      date: '2026-12-20',
      amount: 450_000,
      unitsMilli: 12_345,
      gain: 999,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    const h = await inv.holding(id);
    expect(h).toMatchObject({ book: 0, unitsMilli: 0, realized: -50_000 });
    expect(h.investment.status).toBe('closed');
  });

  it('refuses impossible sales', async () => {
    const { f, inv, fromSbi } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    const sell = {
      action: 'sell' as const,
      date: D,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    };
    await expect(inv.record(id, { ...sell, amount: 100, unitsMilli: 20_000, gain: 0 })).rejects.toMatchObject(
      { reason: 'too-much' },
    );
    await expect(
      inv.record(id, { ...sell, amount: 500_000, unitsMilli: 1_000, gain: -600_000 }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(inv.record(id, { ...sell, amount: 500_000, unitsMilli: 1_000 })).rejects.toMatchObject({
      reason: 'invalid',
    });
  });

  it('dividends paid to the bank are income and do not change the holding', async () => {
    const { f, inv, fromSbi, income } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    await inv.record(id, {
      action: 'dividend',
      date: D,
      amount: 15_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
      categoryId: income,
    });
    expect(await inv.holding(id)).toMatchObject({ book: 1_000_000, income: 15_000 });
    expect((await f.balances.periodTotals(D, D)).income).toBe(15_000);
  });

  it('deleting events keeps units and value from going negative', async () => {
    const { f, inv, fromSbi } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    const sale = await inv.record(id, {
      action: 'sell',
      date: D,
      amount: 1_100_000,
      unitsMilli: 10_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    const [, buy] = await inv.events(id);
    await expect(inv.deleteEvent(buy?.id ?? 0)).rejects.toMatchObject({ reason: 'order' });
    await inv.deleteEvent(sale);
    expect((await inv.holding(id)).investment.status).toBe('active');
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });
});

describe('physical gold and silver', () => {
  it('counts at everything paid (making charges and GST included), never at market price', async () => {
    const { f, inv, net, fromSbi } = await setup();
    await fund(f, f.ids.sbi, 5_000_000);
    const total = InvestmentService.metalTotal({
      weightMg: 10_000,
      ratePerGramPaise: 700_000,
      makingPaise: 500_000,
      gstPaise: 225_000,
    });
    const id = await inv.create({
      type: 'physical_metal',
      name: 'Example necklace',
      metal: 'gold',
      purity: '22K',
      weightMg: 10_000,
      ratePerGramPaise: 700_000,
      makingChargesPaise: 500_000,
      gstPaise: 225_000,
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: total },
    });
    expect(total).toBe(7_725_000);
    expect(await inv.holding(id)).toMatchObject({ book: 7_725_000, value: 7_725_000 });
    await expect(inv.updatePrice(id, D, 80_000_000)).rejects.toMatchObject({ reason: 'not-allowed' });
    expect((await net.netWorth()).assets).toBe(5_000_000 + 5_000_000 - 7_725_000 + 200_000 + 7_725_000);
    expect((await f.balances.periodTotals(D, D)).expenses).toBe(0);
  });

  it('a sale closes the piece with the gain against what was paid', async () => {
    const { f, inv } = await setup();
    const id = await inv.create({
      type: 'physical_metal',
      name: 'Example coin',
      metal: 'silver',
      purity: '999',
      weightMg: 100_000,
      openedOn: D,
      initial: { funding: 'existing', date: D, amount: 900_000 },
    });
    await inv.record(id, {
      action: 'sell',
      date: '2026-12-20',
      amount: 1_000_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    const h = await inv.holding(id);
    expect(h).toMatchObject({ realized: 100_000, book: 0 });
    expect(h.investment.status).toBe('closed');
  });
});

describe('deposits, PPF and EPF', () => {
  it('FD interest credited grows the deposit and is income once; maturity closes it', async () => {
    const { f, inv, fromSbi, income } = await setup();
    const id = await inv.create({
      type: 'fixed_deposit',
      name: 'Example FD',
      institution: 'SBI',
      interestRateBps: 700,
      maturityDate: '2027-12-05',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000 },
    });
    await inv.record(id, {
      action: 'interest_credited',
      date: '2026-12-31',
      amount: 70_000,
      categoryId: income,
    });
    expect(await inv.holding(id)).toMatchObject({ book: 1_070_000, income: 70_000 });
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).income).toBe(70_000);
    await expect(
      inv.record(id, {
        action: 'withdraw',
        date: '2027-01-01',
        amount: 2_000_000,
        accountId: f.ids.sbi,
        paymentMethodId: f.ids.bankTransfer,
      }),
    ).rejects.toMatchObject({ reason: 'too-much' });
    await inv.record(id, {
      action: 'withdraw',
      date: '2027-01-01',
      amount: 1_070_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect((await inv.holding(id)).investment.status).toBe('closed');
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_070_000);
  });

  it('EPF can be funded from salary, which counts as income', async () => {
    const { f, inv, income } = await setup();
    const id = await inv.create({
      type: 'epf',
      name: 'Example EPF',
      openedOn: D,
      initial: { funding: 'salary', date: D, amount: 360_000, categoryId: income },
    });
    expect((await inv.holding(id)).book).toBe(360_000);
    expect((await f.balances.periodTotals(D, D)).income).toBe(360_000);
    await expect(
      inv.create({
        type: 'ppf',
        name: 'Example PPF',
        openedOn: D,
        initial: { funding: 'salary', date: D, amount: 1, categoryId: income },
      }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });
});

describe('loans given and settling up', () => {
  it('lending creates a receivable; principal repaid is not income; interest is', async () => {
    const { f, inv, people, fromSbi, income } = await setup();
    const id = await inv.create({
      type: 'loan_given',
      name: 'Loan to Example Friend',
      personName: 'Example Friend',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000 },
    });
    await inv.record(id, {
      action: 'withdraw',
      date: '2026-12-20',
      amount: 200_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    await inv.record(id, {
      action: 'interest_paid',
      date: '2026-12-20',
      amount: 5_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
      categoryId: income,
    });
    expect((await inv.holding(id)).book).toBe(800_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).income).toBe(5_000);
    expect(await people.owed()).toEqual([
      expect.objectContaining({ name: 'Example Friend', loans: 800_000, shared: 0 }),
    ]);
  });

  it('a friend paying back a shared bill reduces what they owe', async () => {
    const { f, people } = await setup();
    await f.transactions.create({
      type: 'shared_expense',
      date: D,
      amount: 300_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
      shares: [{ personName: 'Example Friend', amount: 100_000 }],
    });
    const [friend] = await people.owed();
    const settle = {
      personId: friend?.personId ?? 0,
      date: '2026-12-10',
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.gpay,
    };
    await expect(people.settle({ ...settle, amount: 100_001 })).rejects.toMatchObject({ reason: 'too-much' });
    const settlement = await people.settle({ ...settle, amount: 60_000 });
    expect((await people.owed())[0]?.shared).toBe(40_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).income).toBe(0);
    await people.deleteSettlement(settlement);
    expect((await people.owed())[0]?.shared).toBe(100_000);
    expect((await f.transactions.list({ type: 'settlement' })).length).toBe(0);
  });
});

describe('IPO', () => {
  it('blocked money stays in the bank and is never counted twice', async () => {
    const { f, ipo, net } = await setup();
    const id = await ipo.apply({
      company: 'Example Ltd',
      applicationDate: D,
      accountId: f.ids.sbi,
      appliedAmount: 1_500_000,
      blocked: true,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    expect((await ipo.blockedByAccount()).get(f.ids.sbi)).toBe(1_500_000);
    const before = (await net.netWorth()).netWorth;

    await ipo.allot(id, { units: 10, pricePaise: 50_000, date: '2026-12-10' });
    const after = await ipo.get(id);
    expect(after.status).toBe('partially_allotted');
    expect(blockedAmount(after)).toBe(1_000_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_500_000);
    expect((await net.netWorth()).netWorth).toBe(before);

    await ipo.setStatus(id, 'refund_received');
    expect((await ipo.blockedByAccount()).size).toBe(0);
    await expect(ipo.setStatus(id, 'applied')).rejects.toMatchObject({ reason: 'status' });
  });

  it('not allotted: nothing moves, the block is released on refund', async () => {
    const { f, ipo } = await setup();
    const id = await ipo.apply({
      company: 'Example Ltd',
      applicationDate: D,
      accountId: f.ids.sbi,
      appliedAmount: 1_500_000,
      blocked: true,
    });
    await ipo.setStatus(id, 'not_allotted');
    expect(blockedAmount(await ipo.get(id))).toBe(1_500_000);
    await ipo.setStatus(id, 'refund_received');
    expect(blockedAmount(await ipo.get(id))).toBe(0);
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    await expect(ipo.allot(id, { units: 1, pricePaise: 1, date: D })).rejects.toMatchObject({
      reason: 'status',
    });
  });
});

describe('the whole book', () => {
  it('stays balanced', async () => {
    const { f, inv, fromSbi, income } = await setup();
    const id = await inv.create({
      type: 'stock',
      name: 'Example Ltd',
      openedOn: D,
      initial: { ...fromSbi, date: D, amount: 1_000_000, unitsMilli: 10_000 },
    });
    await inv.record(id, {
      action: 'sell',
      date: D,
      amount: 300_000,
      unitsMilli: 2_000,
      gain: 100_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    await inv.record(id, {
      action: 'dividend',
      date: D,
      amount: 1_234,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
      categoryId: income,
    });
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });
});
