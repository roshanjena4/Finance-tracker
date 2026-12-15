import { BudgetService } from './budget-service';
import { LoanService } from './loan-service';
import { ReportService } from './report-service';
import { balanceOf, createFinance } from '@/test-utils/finance';

async function setup() {
  const f = await createFinance(); // SBI ₹50,000
  const loans = new LoanService(f.db);
  const reports = new ReportService(f.db, f.platform.files);
  const fromSbi = { accountId: f.ids.sbi, paymentMethodId: f.ids.bankTransfer };
  return { f, loans, reports, fromSbi };
}

describe('LoanService (money borrowed)', () => {
  it('borrowing raises the bank and a liability; it is not income (§7 Borrowing)', async () => {
    const { f, loans, reports, fromSbi } = await setup();
    const id = await loans.create({
      lender: 'Example Relative',
      borrowedOn: '2026-12-02',
      amount: 10_000_000,
      ...fromSbi,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(15_000_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).income).toBe(0);
    const sheet = await reports.balanceSheet('2026-12-14');
    expect(sheet).toMatchObject({ loansOwed: 10_000_000, liabilities: 10_000_000 });
    // Borrowing changes nothing about net worth.
    expect(sheet.netWorth).toBe(5_000_000 + 200_000);
    expect((await loans.get(id))?.loan).toMatchObject({
      outstanding: 10_000_000,
      borrowed: 10_000_000,
      status: 'active',
    });
  });

  it('repaying principal is not an expense; interest is, in its category, and counts in budgets', async () => {
    const { f, loans, fromSbi } = await setup();
    const id = await loans.create({
      lender: 'Example Relative',
      borrowedOn: '2026-12-02',
      amount: 1_000_000,
      ...fromSbi,
    });
    await loans.repay(id, {
      ...fromSbi,
      date: '2026-12-10',
      principal: 400_000,
      interest: 10_000,
      categoryId: f.ids.food,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000 + 1_000_000 - 410_000);
    expect((await f.balances.periodTotals('2026-12-01', '2026-12-31')).expenses).toBe(10_000);
    await new BudgetService(f.db).saveMonth('2026-12', {
      overall: { amount: 100_000, warningPercent: 80 },
      categories: [],
    });
    expect((await new BudgetService(f.db).overview('2026-12')).overall?.status.spent).toBe(10_000);
    expect((await loans.get(id))?.loan).toMatchObject({
      outstanding: 600_000,
      repaid: 400_000,
      interest: 10_000,
    });
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('closes when fully repaid, refuses overpaying, and deletes events safely', async () => {
    const { loans, fromSbi } = await setup();
    const id = await loans.create({
      lender: 'Example Bank',
      borrowedOn: '2026-12-02',
      amount: 500_000,
      ...fromSbi,
    });
    await expect(
      loans.record(id, { action: 'repay', date: '2026-12-05', amount: 600_000, ...fromSbi }),
    ).rejects.toMatchObject({ reason: 'too-much' });
    await expect(
      loans.record(id, { action: 'repay', date: '2026-12-01', amount: 100_000, ...fromSbi }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    const repay = await loans.record(id, {
      action: 'repay',
      date: '2026-12-05',
      amount: 500_000,
      ...fromSbi,
    });
    expect((await loans.get(id))?.loan).toMatchObject({ status: 'closed', outstanding: 0 });
    const borrow = (await loans.get(id))?.events.find((e) => e.loanAction === 'borrow');
    if (!borrow) throw new Error('missing');
    await expect(loans.deleteEvent(borrow.id)).rejects.toMatchObject({ reason: 'order' });
    await loans.deleteEvent(repay);
    expect((await loans.get(id))?.loan).toMatchObject({ status: 'active', outstanding: 500_000 });
  });

  it('loan events are changed only from the loan page', async () => {
    const { f, loans, fromSbi } = await setup();
    const id = await loans.create({
      lender: 'Example Bank',
      borrowedOn: '2026-12-02',
      amount: 500_000,
      ...fromSbi,
    });
    const borrow = (await loans.get(id))?.events[0];
    if (!borrow) throw new Error('missing');
    await expect(f.transactions.delete(borrow.id)).rejects.toMatchObject({ reason: 'type-change' });
    expect(borrow).toMatchObject({ type: 'loan', loanAction: 'borrow', loanLender: 'Example Bank' });
  });
});
