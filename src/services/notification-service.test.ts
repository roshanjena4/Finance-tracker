import { BudgetService } from './budget-service';
import { EmiService } from './emi-service';
import { NotificationService } from './notification-service';
import { RecurringService } from './recurring-service';
import { ReminderService } from './reminder-service';
import { DEFAULT_PREFERENCES } from '@/domain/reminders/notifications';
import { createFinance } from '@/test-utils/finance';

const TODAY = '2026-12-14';

async function setup() {
  const f = await createFinance();
  const reminders = new ReminderService(f.db);
  const notifications = new NotificationService(f.db, f.platform.files, f.platform.notifications);
  return { f, reminders, notifications, port: f.platform.notifications };
}

describe('ReminderService', () => {
  it('creates, completes and repeats reminders', async () => {
    const { reminders } = await setup();
    const once = await reminders.create({
      title: 'Renew car insurance',
      dueDate: '2026-12-20',
      repeat: 'none',
      daysBefore: 3,
    });
    const monthly = await reminders.create({
      title: 'Check statements',
      dueDate: '2026-12-31',
      repeat: 'monthly',
      daysBefore: 0,
    });
    await reminders.markDone(once);
    await reminders.markDone(monthly);
    expect(await reminders.get(once)).toMatchObject({ completedAt: expect.any(String) as string });
    expect(await reminders.get(monthly)).toMatchObject({ dueDate: '2027-01-31', completedAt: null });
    await expect(
      reminders.create({ title: '', dueDate: '2026-12-20', repeat: 'none', daysBefore: 0 }),
    ).rejects.toMatchObject({ reason: 'invalid' });
    await expect(
      reminders.create({ title: 'X', dueDate: '2026-12-20', repeat: 'none', daysBefore: 31 }),
    ).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('stores notification preferences', async () => {
    const { reminders } = await setup();
    expect(await reminders.preferences()).toEqual(DEFAULT_PREFERENCES);
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true, cardDaysBefore: 5 });
    expect(await reminders.preferences()).toMatchObject({ enabled: true, cardDaysBefore: 5 });
  });
});

describe('NotificationService', () => {
  it('schedules nothing until notifications are turned on', async () => {
    const { reminders, notifications, port } = await setup();
    await reminders.create({
      title: 'Pay society maintenance',
      dueDate: '2026-12-20',
      repeat: 'none',
      daysBefore: 0,
    });
    await notifications.sync(TODAY);
    expect(port.scheduled).toEqual([]);
  });

  it('schedules card dues, recurring entries and reminders in full, each opening its screen', async () => {
    const { f, reminders, notifications, port } = await setup();
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true });
    await reminders.create({
      title: 'Pay ₹12,000 society maintenance',
      dueDate: '2026-12-20',
      repeat: 'none',
      daysBefore: 0,
    });
    const card = await f.accounts.create({
      kind: 'credit_card',
      name: 'Example Card',
      bankName: 'Example Bank',
      accountType: 'credit_card',
      openingBalance: 0,
      openingDate: '2026-11-01',
      creditLimit: 10_000_000,
      statementDay: 10,
      dueDay: 28,
      paymentSourceAccountId: f.ids.sbi,
    });
    const cardMethod = (await f.methods.list()).find((m) => m.kind === 'credit_card')?.id ?? 0;
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-02',
      amount: 250_000,
      accountId: card,
      categoryId: f.ids.food,
      paymentMethodId: cardMethod,
    });
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Salary',
      type: 'income',
      amount: 5_000_000,
      accountId: f.ids.icici,
      toAccountId: null,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: '2027-01-01',
      endDate: null,
    });
    await notifications.sync(TODAY);
    expect(port.scheduled.map((n) => `${n.date} | ${n.title} | ${n.body} | ${n.to}`)).toEqual([
      '2026-12-20 | Pay ₹12,000 society maintenance | Due today. | /settings/reminders/1',
      `2026-12-25 | Example Card bill due in 3 days | ₹2,500.00 to pay by 28 Dec 2026. | /cards/${String(card)}`,
      `2026-12-28 | Example Card bill due today | ₹2,500.00 to pay today. | /cards/${String(card)}`,
      '2027-01-01 | Salary: ₹50,000.00 to review | Due today. Tap to confirm, edit or skip it. | /transactions/pending',
      '2027-02-01 | Salary: ₹50,000.00 to review | Due today. Tap to confirm, edit or skip it. | /transactions/pending',
    ]);
  });

  it('notifies once when a budget reaches its warning level and once when exceeded', async () => {
    const { f, reminders, notifications, port } = await setup();
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true });
    await new BudgetService(f.db).saveMonth('2026-12', {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 100_000, warningPercent: 80 }],
    });
    const spend = (amount: number) =>
      f.transactions.create({
        type: 'expense',
        date: TODAY,
        amount,
        accountId: f.ids.sbi,
        categoryId: f.ids.food,
        paymentMethodId: f.ids.gpay,
      });
    await spend(90_000);
    await notifications.checkBudgets(TODAY);
    await notifications.checkBudgets(TODAY);
    await spend(20_000);
    await notifications.checkBudgets(TODAY);
    expect(port.shown).toEqual([
      {
        title: 'Food & Dining budget at 90%',
        body: '₹900.00 spent of ₹1,000.00; ₹100.00 left.',
        to: '/reports/budgets',
      },
      {
        title: 'Food & Dining budget exceeded',
        body: '₹1,100.00 spent of ₹1,000.00, over by ₹100.00.',
        to: '/reports/budgets',
      },
    ]);
  });
});

describe('NotificationService.inbox', () => {
  it('lists what needs attention in full, urgent first, each with the screen that shows it', async () => {
    const { f, reminders, notifications } = await setup();
    await reminders.create({
      title: 'Pay school fees',
      dueDate: '2026-12-14',
      repeat: 'none',
      daysBefore: 0,
    });
    await reminders.create({
      title: 'Renew insurance',
      dueDate: '2027-02-01',
      repeat: 'none',
      daysBefore: 7,
    });
    const recurring = new RecurringService(f.db, f.platform.files);
    await recurring.create({
      name: 'Room rent',
      type: 'expense',
      amount: 1_200_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: '2026-12-10',
      endDate: null,
    });
    await recurring.generate(TODAY);
    const [pending] = await recurring.pendingList();
    await new BudgetService(f.db).saveMonth('2026-12', {
      overall: null,
      categories: [{ categoryId: f.ids.food, amount: 100_000, warningPercent: 80 }],
    });
    await f.transactions.create({
      type: 'expense',
      date: TODAY,
      amount: 150_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });

    const inbox = await notifications.inbox(TODAY);
    expect(inbox.map((i) => [i.kind, i.title, i.urgent, i.to])).toEqual([
      [
        'recurring',
        'Room rent: ₹12,000.00 to review',
        true,
        `/transactions/new?pending=${String(pending?.id)}`,
      ],
      ['reminder', 'Pay school fees', true, '/settings/reminders/1'],
      ['budget', 'Food & Dining budget exceeded', true, '/reports/budgets'],
    ]);
    // Not yet within its seven-day notice: not listed.
    expect(inbox.some((i) => i.title === 'Renew insurance')).toBe(false);
  });
});

describe('EMI notifications', () => {
  async function emiSetup() {
    const s = await setup();
    const emi = new EmiService(
      s.f.db,
      s.f.platform.files,
      () => Date.now(),
      () => TODAY,
    );
    const tree = await s.f.categories.tree('expense');
    const id = await emi.create({
      name: 'Example phone',
      emiType: 'merchant',
      purchaseDate: '2026-12-01',
      price: 3_000_000,
      downPayment: 0,
      categoryId: tree[0]?.id ?? 0,
      sourceAccountId: s.f.ids.icici, // ₹0 recorded
      paymentMethodId: s.f.ids.bankTransfer,
      emi: 500_000,
      tenure: 6,
      firstDueDate: '2026-12-20',
      payDay: 20,
      reminders: { days: '3', time: '07:45', overdueDaily: true },
    });
    return { ...s, emi, id };
  }

  it('schedules EMI reminders at the plan’s time, with a low-balance warning, and stops for paid ones', async () => {
    const { reminders, notifications, port, emi, id } = await emiSetup();
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true });
    await notifications.sync(TODAY);
    const ours = port.scheduled.filter((n) => n.to === `/emi/${String(id)}`);
    expect(ours.find((n) => n.date === '2026-12-17')).toMatchObject({
      time: '07:45',
      title: 'Example phone EMI due in 3 days',
    });
    expect(ours.some((n) => n.title === 'Not enough recorded in Example ICICI for Example phone EMI')).toBe(
      true,
    );
    expect(await notifications.inbox('2026-12-18')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'emi', title: 'Example phone EMI due 20 Dec 2026' }),
      ]),
    );

    await emi.setReminders(id, { paused: true });
    await notifications.sync(TODAY);
    expect(port.scheduled.filter((n) => n.to === `/emi/${String(id)}`)).toHaveLength(0);
  });

  it('can be turned off for all EMI plans, and tells at once about a bounce', async () => {
    const { reminders, notifications, port, emi, id } = await emiSetup();
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true, emi: false });
    await notifications.sync(TODAY);
    expect(port.scheduled.filter((n) => n.to.startsWith('/emi/'))).toHaveLength(0);
    await reminders.setPreferences({ ...DEFAULT_PREFERENCES, enabled: true });
    const [first] = (await emi.plan(id)).schedule;
    if (!first) throw new Error('missing');
    await emi.bounce(id, first.id, { date: '2026-12-20', kind: 'bounced' });
    await notifications.emiBounced(id, first.id);
    expect(port.shown.at(-1)?.title).toBe('Example phone EMI bounced');
  });
});
