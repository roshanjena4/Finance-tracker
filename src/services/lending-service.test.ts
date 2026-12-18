import { LendingError, LendingService } from './lending-service';
import { PeopleService } from './people-service';
import { balanceOf, createFinance, fund } from '@/test-utils/finance';

const D = '2026-01-01';
/** Money put into SBI before the loans, so they can be paid from it. */
const FUNDS = 100_000_000;

async function setup(today = '2026-12-31') {
  const f = await createFinance();
  await fund(f, f.ids.sbi, FUNDS);
  const lending = new LendingService(
    f.db,
    f.platform.files,
    () => Date.now(),
    () => today,
  );
  const tree = await f.categories.tree();
  const income = tree.find((c) => c.name === 'Income')?.id ?? 0;
  const fromSbi = { funding: 'account' as const, accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer };
  const back = { accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer };
  return { f, lending, income, fromSbi, back };
}

describe('lending', () => {
  it('lends with simple interest, saves borrower details and witnesses, and estimates interest due', async () => {
    const { f, lending, fromSbi } = await setup();
    const ravi = await lending.createBorrower('Ravi', { phone: '98765 43210', relationship: 'Friend' });
    const id = await lending.lend({
      personId: ravi,
      date: D,
      amount: 10_000_000, // ₹1,00,000
      funding: fromSbi,
      terms: { method: 'simple', rateBps: 1_200, period: 'year' },
      dueDate: '2026-06-30',
      witnesses: [
        { name: 'Asha', phone: null, address: 'Pune' },
        { name: '  ', phone: null, address: null },
      ],
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(FUNDS + 5_000_000 - 10_000_000);
    const loan = await lending.loan(id);
    expect(loan.investment.name).toBe('Loan to Ravi');
    expect(loan.borrower).toMatchObject({ name: 'Ravi', phone: '98765 43210', relationship: 'Friend' });
    expect(loan.witnesses.map((w) => w.name)).toEqual(['Asha']);
    expect(loan.terms).toMatchObject({ method: 'simple', rateBps: 1_200, period: 'year' });
    // 12% a year on ₹1,00,000 for 364 days.
    expect(loan.position.interestDue).toBe(Math.round((10_000_000 * 0.12 * 364) / 365));
    expect(loan.overdue).toBe(true);

    const overview = await lending.overview();
    expect(overview.borrowers).toHaveLength(1);
    expect(overview.outstanding).toBe(10_000_000);
    expect(overview.receivable).toBe(10_000_000 + loan.position.interestDue);
  });

  it('records interest-only, partial and full repayments; interest is income only when received', async () => {
    const { f, lending, income, fromSbi, back } = await setup();
    const p = await lending.createBorrower('Meena');
    const id = await lending.lend({
      personId: p,
      date: D,
      amount: 1_000_000,
      funding: fromSbi,
      terms: { method: 'simple', rateBps: 200, period: 'month' },
    });
    expect((await f.balances.periodTotals('2026-01-01', '2026-12-31')).income).toBe(0);

    await lending.repay(id, {
      ...back,
      date: '2026-02-01',
      principal: 0,
      interest: 20_000,
      categoryId: income,
    });
    await lending.repay(id, { ...back, date: '2026-03-01', principal: 400_000, interest: 0 });
    await expect(
      lending.repay(id, { ...back, date: '2026-03-02', principal: 700_000, interest: 0 }),
    ).rejects.toBeInstanceOf(LendingError);
    await lending.repay(id, {
      ...back,
      date: '2026-04-01',
      principal: 600_000,
      interest: 15_000,
      categoryId: income,
    });

    const loan = await lending.loan(id);
    expect(loan.investment.status).toBe('closed');
    expect(loan.position).toMatchObject({
      outstanding: 0,
      interestReceived: 35_000,
      principalRepaid: 1_000_000,
    });
    expect((await f.balances.periodTotals('2026-01-01', '2026-12-31')).income).toBe(35_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(FUNDS + 5_000_000 + 35_000);
  });

  it('a fixed amount loan expects the agreed total, whatever the dates', async () => {
    const { lending, fromSbi } = await setup();
    const p = await lending.createBorrower('Kiran');
    await expect(
      lending.lend({
        personId: p,
        date: D,
        amount: 500_000,
        funding: fromSbi,
        terms: { method: 'fixed', agreedAmount: 400_000 },
      }),
    ).rejects.toBeInstanceOf(LendingError);
    const id = await lending.lend({
      personId: p,
      date: D,
      amount: 500_000,
      funding: fromSbi,
      terms: { method: 'fixed', agreedAmount: 550_000 },
    });
    expect((await lending.loan(id)).position).toMatchObject({ interestDue: 50_000, receivable: 550_000 });
  });

  it('lending more reopens a repaid loan; the person page combines loans and shared expenses', async () => {
    const { f, lending, fromSbi, back } = await setup();
    const p = await lending.createBorrower('Sam');
    const id = await lending.lend({
      personId: p,
      date: D,
      amount: 100_000,
      funding: fromSbi,
      terms: { method: 'none' },
    });
    await lending.repay(id, { ...back, date: '2026-02-01', principal: 100_000, interest: 0 });
    expect((await lending.loan(id)).investment.status).toBe('closed');
    await lending.lendMore(id, { ...back, date: '2026-03-01', amount: 50_000 });
    expect((await lending.loan(id)).position.outstanding).toBe(50_000);

    const detail = await lending.borrower(p);
    expect(detail.summary).toMatchObject({ outstanding: 50_000, activeLoans: 1, shared: 0 });
    expect((await new PeopleService(f.db).owed()).find((o) => o.personId === p)?.loans).toBe(50_000);
  });

  it('refuses a duplicate borrower name and keeps edits to details', async () => {
    const { lending } = await setup();
    const p = await lending.createBorrower('Anil');
    await expect(lending.createBorrower(' anil ')).rejects.toMatchObject({ reason: 'duplicate' });
    await lending.updateBorrower(p, 'Anil Kumar', { address: 'Main road', notes: 'Cousin' });
    expect((await lending.borrower(p)).borrower).toMatchObject({
      name: 'Anil Kumar',
      address: 'Main road',
      notes: 'Cousin',
    });
  });

  it('stores labelled documents, witness ID proofs and borrower ID proofs encrypted', async () => {
    const { lending, fromSbi } = await setup();
    const p = await lending.createBorrower('Devi');
    const id = await lending.lend({
      personId: p,
      date: D,
      amount: 100_000,
      funding: fromSbi,
      terms: { method: 'none' },
    });
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const doc = await lending.attachLoanDocument(id, png, 'image/png', 'collateral', 'Gold chain');
    const w = await lending.addWitness(id, { name: 'Raj', phone: '1', address: null });
    await lending.attachWitnessDocument(w, png, 'image/png');
    await lending.attachBorrowerDocument(p, png, 'image/png', 'Aadhaar');

    const loan = await lending.loan(id);
    expect(loan.documents).toMatchObject([{ label: 'collateral', note: 'Gold chain' }]);
    expect(loan.witnesses[0]?.documents).toHaveLength(1);
    expect((await lending.borrower(p)).documents).toMatchObject([{ note: 'Aadhaar' }]);
    expect((await lending.readDocument(doc.id)).data).toEqual(png);

    await lending.removeWitness(w);
    expect((await lending.loan(id)).witnesses).toHaveLength(0);
  });
});
