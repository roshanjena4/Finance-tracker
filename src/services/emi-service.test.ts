import { EmiService, type EmiPlanInput } from './emi-service';
import { ReportService } from './report-service';
import { balanceOf, createFinance, fund } from '@/test-utils/finance';

const TODAY = '2027-01-15';

async function setup() {
  const f = await createFinance(); // SBI ₹50,000, ICICI ₹0, cash ₹2,000, opened 1 Dec 2026
  await fund(f, f.ids.sbi, 20_000_000, '2026-12-01'); // ₹2,00,000 more
  const emi = new EmiService(
    f.db,
    f.platform.files,
    () => Date.now(),
    () => TODAY,
  );
  const reports = new ReportService(f.db, f.platform.files);
  const tree = await f.categories.tree();
  const shopping = tree.find((c) => c.name === 'Shopping')?.id ?? f.ids.food;
  const financial = tree.find((c) => c.name === 'Financial')?.id ?? f.ids.food;
  const phone = (over: Partial<EmiPlanInput> = {}): EmiPlanInput => ({
    name: 'Example phone',
    emiType: 'bank_loan',
    lender: 'Example Bank',
    purchaseDate: '2026-12-10',
    price: 6_000_000,
    downPayment: 1_000_000,
    downPaymentAccountId: f.ids.sbi,
    downPaymentMethodId: f.ids.bankTransfer,
    categoryId: shopping,
    sourceAccountId: f.ids.sbi,
    paymentMethodId: f.ids.bankTransfer,
    emi: 500_000,
    tenure: 10,
    firstDueDate: '2027-01-05',
    payDay: 5,
    ...over,
  });
  const expenses = async (from: string, to: string) => (await f.balances.periodTotals(from, to)).expenses;
  return { f, emi, reports, phone, shopping, financial, expenses };
}

const SBI_START = 5_000_000 + 20_000_000;

describe('EMI plans', () => {
  it('records only the down payment as spending, and the rest as EMI still to pay', async () => {
    const { f, emi, reports, phone, expenses } = await setup();
    const id = await emi.create(phone());
    const plan = await emi.plan(id);
    expect(plan.schedule).toHaveLength(10);
    expect(plan.schedule.map((i) => i.dueDate).slice(0, 3)).toEqual([
      '2027-01-05',
      '2027-02-05',
      '2027-03-05',
    ]);
    expect(plan.outstanding).toBe(5_000_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(SBI_START - 1_000_000);
    expect(await expenses('2026-12-01', '2026-12-31')).toBe(1_000_000);
    const sheet = await reports.balanceSheet(TODAY);
    expect(sheet.emiOwed).toBe(5_000_000);
    // Net worth falls by the whole cost on the purchase day: ₹10,000 paid and ₹50,000 owed.
    expect(sheet.netWorth).toBe(SBI_START - 1_000_000 + 200_000 - 5_000_000);
    expect(await emi.outstandingAsOf('2026-12-09')).toBe(0);
  });

  it('supports merchant EMI with no down payment, and several plans at once', async () => {
    const { emi, phone } = await setup();
    await emi.create(phone());
    await emi.create(
      phone({ name: 'Example TV', emiType: 'merchant', downPayment: 0, emi: 300_000, tenure: 6 }),
    );
    const o = await emi.overview();
    expect(o.active).toHaveLength(2);
    expect(o.outstanding).toBe(5_000_000 + 1_800_000);
    expect(o.thisMonth).toBe(500_000 + 300_000);
    expect(o.overdue.map((x) => x.instalment.number)).toEqual([1, 1]);
  });

  it('refuses invalid plans', async () => {
    const { emi, phone } = await setup();
    await expect(emi.create(phone({ downPayment: 6_000_000 }))).rejects.toMatchObject({ reason: 'invalid' });
    await expect(emi.create(phone({ tenure: 0 }))).rejects.toMatchObject({ reason: 'invalid' });
    await expect(emi.create(phone({ payDay: 32 }))).rejects.toMatchObject({ reason: 'invalid' });
    await expect(emi.create(phone({ firstDueDate: '2026-12-01' }))).rejects.toMatchObject({
      reason: 'invalid',
    });
    await expect(emi.create(phone({ emi: -5 }))).rejects.toMatchObject({ reason: 'invalid' });
    await expect(
      emi.create(phone({ paymentMethodId: (await setup()).f.ids.cashMethod })),
    ).rejects.toMatchObject({
      reason: 'invalid',
    });
  });

  it('records a confirmed payment once, from the plan’s own account, and never twice', async () => {
    const { f, emi, phone, expenses } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.pay(id, first.id, { date: '2027-01-05', reference: 'UTR123' });
    await expect(emi.pay(id, first.id, { date: '2027-01-05' })).rejects.toMatchObject({
      reason: 'not-unpaid',
    });
    const plan = await emi.plan(id);
    expect(plan.paidCount).toBe(1);
    expect(plan.outstanding).toBe(4_500_000);
    expect(plan.schedule[0]).toMatchObject({ status: 'paid', paidOn: '2027-01-05', reference: 'UTR123' });
    expect(await balanceOf(f, f.ids.sbi)).toBe(SBI_START - 1_000_000 - 500_000);
    expect(await expenses('2027-01-01', '2027-01-31')).toBe(500_000);
    const t = await f.transactions.get(plan.schedule[0]?.transactionId ?? 0);
    expect(t?.transaction).toMatchObject({
      accountId: f.ids.sbi,
      amount: 500_000,
      description: 'Example phone: EMI 1 of 10',
    });
  });

  it('marks nothing paid when the payment can’t be recorded', async () => {
    const { f, emi, phone } = await setup();
    const id = await emi.create(phone({ sourceAccountId: f.ids.icici, emi: 500_000 })); // ICICI holds ₹0
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await expect(emi.pay(id, first.id, { date: '2027-01-05' })).rejects.toMatchObject({
      name: 'BalanceError',
    });
    const plan = await emi.plan(id);
    expect(plan.paidCount).toBe(0);
    expect(plan.outstanding).toBe(5_000_000);
  });

  it('keeps EMI transactions tied to the plan, and can undo a payment', async () => {
    const { f, emi, phone } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    const t = await emi.pay(id, first.id, { date: '2027-01-05' });
    await expect(f.transactions.delete(t)).rejects.toMatchObject({ reason: 'emi-plan' });
    expect(await emi.planOfTransaction(t)).toBe(id);
    await emi.undoPayment(id, first.id);
    expect((await emi.plan(id)).outstanding).toBe(5_000_000);
    expect((await f.transactions.get(t))?.transaction.status).toBe('deleted');
    await emi.pay(id, first.id, { date: '2027-01-06' });
  });

  it('pays from a credit card as a card expense, without touching the bank', async () => {
    const { f, emi, phone } = await setup();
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
    const id = await emi.create(
      phone({ emiType: 'merchant', sourceAccountId: card, paymentMethodId: cardMethod }),
    );
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.pay(id, first.id, { date: '2027-01-05' });
    expect(await balanceOf(f, card)).toBe(500_000);
    expect(await balanceOf(f, f.ids.sbi)).toBe(SBI_START - 1_000_000);
    // Paying the card bill later is not another expense.
    await f.transactions.create({
      type: 'card_payment',
      date: '2027-01-10',
      amount: 500_000,
      accountId: f.ids.sbi,
      toAccountId: card,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect((await f.balances.periodTotals('2027-01-01', '2027-01-31')).expenses).toBe(500_000);
  });

  it('records a bounce with separate charges, keeps the instalment unpaid on its date, and takes a retry', async () => {
    const { emi, phone, financial, expenses } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.bounce(id, first.id, {
      date: '2027-01-05',
      kind: 'bounced',
      reason: 'Not enough balance',
      charges: [
        { kind: 'bounce', amount: 59_000 },
        { kind: 'late_fee', amount: 50_000 },
      ],
      chargeCategoryId: financial,
    });
    let plan = await emi.plan(id);
    expect(plan.schedule[0]).toMatchObject({ status: 'bounced', state: 'bounced', dueDate: '2027-01-05' });
    expect(plan.outstanding).toBe(5_000_000);
    expect(plan.chargesPaid).toBe(109_000);
    expect(plan.schedule).toHaveLength(10);
    expect(await expenses('2027-01-01', '2027-01-31')).toBe(109_000);
    await emi.reschedule(id, first.id, '2027-01-12', 'Bank retry date');
    plan = await emi.plan(id);
    expect(plan.schedule[0]).toMatchObject({ dueDate: '2027-01-12', originalDueDate: '2027-01-05' });
    expect(plan.schedule[1]?.dueDate).toBe('2027-02-05');
    await emi.pay(id, first.id, { date: '2027-01-12' });
    plan = await emi.plan(id);
    expect(plan.schedule[0]?.status).toBe('paid');
    expect(plan.events.map((e) => e.kind)).toEqual(
      expect.arrayContaining([
        'created',
        'down_payment',
        'bounced',
        'charge',
        'charge',
        'rescheduled',
        'paid',
      ]),
    );
  });

  it('takes an extra payment and the lender’s revised schedule, keeping the old one as history', async () => {
    const { emi, phone } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.pay(id, first.id, { date: '2027-01-05' });
    // ₹45,000 left. Pay ₹10,000 extra; the bank says 7 instalments of ₹5,000 remain.
    await emi.prepay(id, { date: '2027-01-10', amount: 1_000_000, revise: { mode: 'tenure', remaining: 7 } });
    let plan = await emi.plan(id);
    expect(plan.paidCount).toBe(1);
    expect(plan.remainingCount).toBe(7);
    expect(plan.outstanding).toBe(3_500_000);
    expect(plan.prepaid).toBe(1_000_000);
    expect(plan.instalments.filter((i) => i.status === 'replaced')).toHaveLength(9);
    expect(plan.schedule.map((i) => i.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(plan.plan.tenure).toBe(8);
    // Then a lower EMI for the same months.
    await emi.prepay(id, { date: '2027-01-20', amount: 500_000, revise: { mode: 'emi', emi: 420_000 } });
    plan = await emi.plan(id);
    expect(plan.remainingCount).toBe(7);
    expect(plan.outstanding).toBe(7 * 420_000);
    expect(plan.plan.emi).toBe(420_000);
    expect(await emi.outstandingAsOf()).toBe(7 * 420_000);
  });

  it('closes a plan early with the lender’s settlement and charges, keeping its history', async () => {
    const { emi, phone, financial, reports } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.pay(id, first.id, { date: '2027-01-05' });
    await emi.closeEarly(id, {
      date: '2027-01-14',
      settlement: 4_300_000,
      charges: [{ kind: 'foreclosure', amount: 86_000 }],
      chargeCategoryId: financial,
      reference: 'CL-9',
    });
    const plan = await emi.plan(id);
    expect(plan.plan).toMatchObject({ status: 'closed_early', closedOn: '2027-01-14' });
    expect(plan.outstanding).toBe(0);
    expect(plan.instalments.filter((i) => i.status === 'cancelled')).toHaveLength(9);
    expect(plan.paidCount).toBe(1);
    expect((await reports.balanceSheet(TODAY)).emiOwed).toBe(0);
    expect(await emi.outstandingAsOf('2027-01-13')).toBe(4_500_000);
    await expect(emi.pay(id, plan.instalments[1]?.id ?? 0, { date: TODAY })).rejects.toMatchObject({
      reason: 'closed',
    });
    expect((await emi.overview()).closedEarly).toHaveLength(1);
  });

  it('completes a plan when the last instalment is paid', async () => {
    const { emi, phone } = await setup();
    const id = await emi.create(phone({ tenure: 2, emi: 2_500_000 }));
    for (const i of (await emi.plan(id)).schedule)
      await emi.pay(id, i.id, { date: i.dueDate > TODAY ? TODAY : i.dueDate });
    expect((await emi.plan(id)).plan.status).toBe('completed');
    expect((await emi.overview()).completed).toHaveLength(1);
  });

  it('edits only unpaid instalments, and removes a plan only while nothing is paid', async () => {
    const { f, emi, phone, shopping } = await setup();
    const id = await emi.create(phone());
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.pay(id, first.id, { date: '2027-01-05' });
    await emi.update(id, { name: 'Example phone', categoryId: shopping, emi: 520_000, payDay: 7 });
    const plan = await emi.plan(id);
    expect(plan.schedule[0]?.amount).toBe(500_000);
    expect(plan.schedule[1]).toMatchObject({ amount: 520_000, dueDate: '2027-02-07' });
    expect(plan.outstanding).toBe(9 * 520_000);
    await expect(emi.delete(id)).rejects.toMatchObject({ reason: 'has-history' });

    const other = await emi.create(phone({ name: 'Example laptop' }));
    await emi.delete(other);
    expect(await balanceOf(f, f.ids.sbi)).toBe(SBI_START - 1_000_000 - 500_000);
  });

  it('stores labelled documents encrypted', async () => {
    const { emi, phone } = await setup();
    const id = await emi.create(phone());
    const record = await emi.attachDocument(id, new Uint8Array([1, 2, 3]), 'image/png', 'invoice', 'Bill');
    expect((await emi.plan(id)).attachments).toMatchObject([
      { id: record.id, label: 'invoice', note: 'Bill' },
    ]);
    expect((await emi.readDocument(record.id)).data).toEqual(new Uint8Array([1, 2, 3]));
    await emi.removeDocument(id, record.id);
    expect((await emi.plan(id)).attachments).toHaveLength(0);
  });
});
