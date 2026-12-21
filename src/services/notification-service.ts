import dayjs from 'dayjs';
import { monthOf } from '@/domain/budgets/budget';
import { dueDateFor, firstStatementOnOrAfter } from '@/domain/cards/cycles';
import { occurrencesUntil } from '@/domain/recurring/schedule';
import {
  budgetNotification,
  planNotifications,
  type CardBillInput,
  type PlannedNotification,
  type RecurringInput,
} from '@/domain/reminders/notifications';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import { RecurringRepository } from '@/infrastructure/database/repositories/recurring-repository';
import type { NotificationPermission, NotificationPort } from '@/infrastructure/platform/notifications';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { formatINR } from '@/domain/money/money';
import { formatDate } from '@/utils/dates';
import { planEmiNotifications, type EmiNotificationPlan } from '@/domain/emi/notifications';
import { parseReminderDays } from '@/domain/emi/schedule';
import { BudgetService } from './budget-service';
import { CreditCardService } from './credit-card-service';
import { EmiService } from './emi-service';
import { RecurringService } from './recurring-service';
import { ReminderService } from './reminder-service';
import { ReportService } from './report-service';

export type { NotificationPermission } from '@/infrastructure/platform/notifications';

const HORIZON_DAYS = 60;

export type InboxKind = 'card-bill' | 'recurring' | 'reminder' | 'budget' | 'emi';

/**
 * One item on the in-app Notifications screen, in full (owner's decision, December 2026: titles,
 * names and amounts are shown, not hidden). `to` is the screen that shows the item itself.
 */
export interface InboxItem {
  key: string;
  kind: InboxKind;
  title: string;
  body: string;
  /** The date it is about (a due date, an entry's date). */
  date: string;
  /** Overdue, or due today: shown first and counted on the bell. */
  urgent: boolean;
  to: string;
}

/**
 * Turns card bills, recurring entries, the person's reminders and budget crossings into device
 * notifications, and lists what needs attention for the in-app Notifications screen. Text is in
 * full, with names and amounts (owner's decision, December 2026, replacing the generic text of
 * MASTER_REQUIREMENTS §18); a tap opens the item's screen.
 */
export class NotificationService {
  private readonly cards: CreditCardService;
  private readonly budgets: BudgetService;
  private readonly reminders: ReminderService;
  private readonly reports: ReportService;
  private readonly recurring: RecurringService;
  private readonly emi: EmiService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    private readonly port: NotificationPort,
    now: () => number = () => Date.now(),
  ) {
    this.cards = new CreditCardService(db, files, now);
    this.budgets = new BudgetService(db, now);
    this.reminders = new ReminderService(db, now);
    this.reports = new ReportService(db, files, now);
    this.recurring = new RecurringService(db, files, now);
    this.emi = new EmiService(db, files, now);
  }

  /**
   * Everything that needs the person's attention, newest concern first: overdue and due card bills,
   * recurring entries waiting for review, reminders that are due or coming up within their notice
   * period, and budgets past their warning level this month. Independent of the notification
   * switches: the inbox always shows what is due.
   */
  async inbox(today: string): Promise<InboxItem[]> {
    const items: InboxItem[] = [];
    const preferences = await this.reminders.preferences();

    for (const bill of await this.reports.upcomingBills(today)) {
      const daysLeft = dayjs(bill.dueDate).diff(dayjs(today), 'day');
      if (!bill.overdue && daysLeft > Math.max(preferences.cardDaysBefore, 0)) continue;
      items.push({
        key: `bill-${String(bill.cardId)}-${bill.dueDate}`,
        kind: 'card-bill',
        title: bill.overdue
          ? `${bill.name} bill is overdue`
          : `${bill.name} bill due ${formatDate(bill.dueDate)}`,
        body: `${formatINR(bill.remaining)} to pay, minimum ${formatINR(bill.minimumDue)}${bill.minimumIsEstimate ? ' (estimate)' : ''}`,
        date: bill.dueDate,
        urgent: bill.overdue || daysLeft <= 0,
        to: `/cards/${String(bill.cardId)}`,
      });
    }

    for (const p of await this.recurring.pendingList()) {
      items.push({
        key: `pending-${String(p.id)}`,
        kind: 'recurring',
        title: `${p.rule.name}: ${formatINR(p.rule.amount)} to review`,
        body: `Due ${formatDate(p.dueDate)} from ${p.rule.accountName}. Confirm, edit or skip it.`,
        date: p.dueDate,
        urgent: p.dueDate <= today,
        to: `/transactions/new?pending=${String(p.id)}`,
      });
    }

    for (const r of await this.reminders.list()) {
      if (!r.isEnabled || r.completedAt !== null) continue;
      const daysLeft = dayjs(r.dueDate).diff(dayjs(today), 'day');
      if (daysLeft > r.daysBefore) continue;
      items.push({
        key: `reminder-${String(r.id)}`,
        kind: 'reminder',
        title: r.title,
        body: `${daysLeft < 0 ? 'Was due' : 'Due'} ${formatDate(r.dueDate)}${r.notes ? `. ${r.notes}` : ''}`,
        date: r.dueDate,
        urgent: daysLeft <= 0,
        to: `/settings/reminders/${String(r.id)}`,
      });
    }

    for (const v of await this.emi.plans(today)) {
      if (v.plan.status !== 'active') continue;
      const lead = Math.max(0, ...parseReminderDays(v.plan.reminders.days));
      for (const i of v.schedule) {
        if (i.status === 'paid') continue;
        const daysLeft = dayjs(i.dueDate).diff(dayjs(today), 'day');
        const late = i.state === 'overdue' || (i.state === 'bounced' && daysLeft < 0);
        if (!late && daysLeft > lead) continue;
        items.push({
          key: `emi-${String(i.id)}`,
          kind: 'emi',
          title: late
            ? `${v.plan.name} EMI ${i.state === 'bounced' ? 'bounced and still unpaid' : 'is overdue'}`
            : daysLeft === 0
              ? `${v.plan.name} EMI due today`
              : `${v.plan.name} EMI due ${formatDate(i.dueDate)}`,
          body: `${formatINR(i.amount)}, instalment ${String(i.number)} of ${String(v.plan.tenure)}, from ${v.sourceName}`,
          date: i.dueDate,
          urgent: late || daysLeft <= 0,
          to: `/emi/${String(v.plan.id)}`,
        });
      }
    }

    const overview = await this.budgets.overview(monthOf(today));
    for (const line of [overview.overall, ...overview.categories]) {
      if (!line || line.status.level === 'ok') continue;
      const over = line.status.level === 'exceeded';
      items.push({
        key: `budget-${String(line.budgetId)}`,
        kind: 'budget',
        title: over
          ? `${line.name} budget exceeded`
          : `${line.name} budget at ${String(line.status.percent)}%`,
        body: over
          ? `Over by ${formatINR(-line.status.remaining)}: ${formatINR(line.status.spent)} spent of ${formatINR(line.status.budget)}`
          : `${formatINR(line.status.remaining)} left of ${formatINR(line.status.budget)}`,
        date: today,
        urgent: over,
        to: '/reports/budgets',
      });
    }

    return items.sort((a, b) =>
      a.urgent !== b.urgent ? (a.urgent ? -1 : 1) : a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
    );
  }

  permission(): Promise<NotificationPermission> {
    return this.port.permission();
  }

  requestPermission(): Promise<NotificationPermission> {
    return this.port.requestPermission();
  }

  /** Card bills still owed: the latest statement while it is unpaid, and the next one if spent on. */
  private async cardBills(today: string): Promise<CardBillInput[]> {
    const bills: CardBillInput[] = [];
    const cards = (await new AccountRepository(this.db).list()).filter(
      (a) => a.kind === 'credit_card' && a.isActive && a.statementDay !== null && a.dueDay !== null,
    );
    for (const card of cards) {
      const summary = await this.cards.summary(card.id, today);
      const latest = summary.latest;
      if (latest && latest.remaining > 0 && latest.statement.dueDate >= today)
        bills.push({
          cardId: card.id,
          name: card.name,
          dueDate: latest.statement.dueDate,
          amount: latest.remaining,
        });
      if (summary.unbilled > 0 && card.statementDay !== null && card.dueDay !== null)
        bills.push({
          cardId: card.id,
          name: card.name,
          dueDate: dueDateFor(firstStatementOnOrAfter(today, card.statementDay), card.dueDay),
          amount: summary.unbilled,
        });
    }
    return bills;
  }

  private async recurringItems(today: string): Promise<RecurringInput[]> {
    const until = dayjs(today).add(HORIZON_DAYS, 'day').format('YYYY-MM-DD');
    const items: RecurringInput[] = [];
    for (const rule of await new RecurringRepository(this.db).rules()) {
      if (!rule.isEnabled) continue;
      for (const date of occurrencesUntil(
        { frequency: rule.frequency, every: rule.every, startDate: rule.startDate, endDate: rule.endDate },
        rule.nextIndex,
        until,
      ))
        if (date >= today) items.push({ ruleId: rule.id, name: rule.name, date, amount: rule.amount });
    }
    return items;
  }

  /** EMI plans whose reminders are on and not paused, with what is unpaid. */
  private async emiPlans(today: string): Promise<EmiNotificationPlan[]> {
    const out: EmiNotificationPlan[] = [];
    for (const v of await this.emi.plans(today)) {
      const r = v.plan.reminders;
      if (v.plan.status !== 'active' || !r.on || r.paused) continue;
      out.push({
        planId: v.plan.id,
        name: v.plan.name,
        sourceName: v.sourceName,
        sourceKind: v.sourceKind,
        reminderDays: parseReminderDays(r.days),
        time: r.time,
        overdueDaily: r.overdueDaily,
        available: await this.emi.availableFor(v.plan.sourceAccountId, today),
        tenure: v.plan.tenure,
        unpaid: v.schedule
          .filter((i) => i.status !== 'paid')
          .map((i) => ({
            id: i.id,
            number: i.number,
            dueDate: i.dueDate,
            amount: i.amount,
            bounced: i.status === 'bounced',
          })),
      });
    }
    return out;
  }

  /** What would be scheduled now. */
  async plan(today: string): Promise<PlannedNotification[]> {
    const preferences = await this.reminders.preferences();
    if (!preferences.enabled) return [];
    const reminders = (await this.reminders.list()).filter((r) => r.isEnabled && r.completedAt === null);
    const emi = preferences.emi
      ? planEmiNotifications({
          today,
          horizonDays: HORIZON_DAYS,
          plans: await this.emiPlans(today),
          formatAmount: (paise) => formatINR(paise),
          formatDay: formatDate,
        })
      : [];
    return [
      ...this.general(
        today,
        preferences,
        reminders,
        await this.cardBills(today),
        await this.recurringItems(today),
      ),
      ...emi,
    ].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time ?? '09:00') < (b.time ?? '09:00') ? -1 : 1,
    );
  }

  private general(
    today: string,
    preferences: Awaited<ReturnType<ReminderService['preferences']>>,
    reminders: Awaited<ReturnType<ReminderService['list']>>,
    cardBills: CardBillInput[],
    recurring: RecurringInput[],
  ): PlannedNotification[] {
    return planNotifications({
      today,
      horizonDays: HORIZON_DAYS,
      preferences,
      cardBills: preferences.cardDue ? cardBills : [],
      recurring: preferences.recurring ? recurring : [],
      reminders,
      formatAmount: (paise) => formatINR(paise),
      formatDay: formatDate,
    });
  }

  /** Replaces the device's scheduled notifications with the current plan. */
  async sync(today: string): Promise<void> {
    await this.port.replaceScheduled(await this.plan(today));
  }

  /** Tells the person at once that an EMI instalment bounced (it stays unpaid until confirmed). */
  async emiBounced(planId: number, instalmentId: number): Promise<void> {
    const preferences = await this.reminders.preferences();
    if (!preferences.enabled || !preferences.emi) return;
    const v = await this.emi.plan(planId);
    const i = v.instalments.find((x) => x.id === instalmentId);
    if (!i || !v.plan.reminders.on) return;
    await this.port.showNow({
      title: `${v.plan.name} EMI bounced`,
      body: `${formatINR(i.amount)}, instalment ${String(i.number)} of ${String(v.plan.tenure)}, is still unpaid. Pay it and confirm it in the app.`,
      to: `/emi/${String(planId)}`,
    });
  }

  /**
   * Notifies once for each budget that newly reached its warning level or was exceeded this month.
   * Crossings are recorded even when budget notifications are off, so turning them on later does
   * not bring up old news.
   */
  async checkBudgets(today: string): Promise<number> {
    const crossings = await this.budgets.takeCrossings(monthOf(today));
    const preferences = await this.reminders.preferences();
    if (!preferences.enabled || !preferences.budgets || crossings.length === 0) return crossings.length;
    const overview = await this.budgets.overview(monthOf(today));
    const lines = [overview.overall, ...overview.categories];
    for (const crossing of crossings) {
      const line = lines.find((l) => l?.budgetId === crossing.budgetId);
      if (!line) continue;
      await this.port.showNow(
        budgetNotification(
          {
            name: line.name,
            spent: line.status.spent,
            budget: line.status.budget,
            percent: line.status.percent,
            level: crossing.level,
          },
          (paise) => formatINR(paise),
        ),
      );
    }
    return crossings.length;
  }
}
