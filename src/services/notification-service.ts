import dayjs from 'dayjs';
import { monthOf } from '@/domain/budgets/budget';
import { dueDateFor, firstStatementOnOrAfter } from '@/domain/cards/cycles';
import { occurrencesUntil } from '@/domain/recurring/schedule';
import {
  BUDGET_NOTIFICATION,
  planNotifications,
  type PlannedNotification,
} from '@/domain/reminders/notifications';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import { RecurringRepository } from '@/infrastructure/database/repositories/recurring-repository';
import type { NotificationPermission, NotificationPort } from '@/infrastructure/platform/notifications';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { BudgetService } from './budget-service';
import { CreditCardService } from './credit-card-service';
import { ReminderService } from './reminder-service';

export type { NotificationPermission } from '@/infrastructure/platform/notifications';

const HORIZON_DAYS = 60;

/**
 * Turns card due dates, recurring dates, the person's reminders and budget crossings into device
 * notifications. All text is generic (MASTER_REQUIREMENTS §18); details are only ever shown inside
 * the unlocked app.
 */
export class NotificationService {
  private readonly cards: CreditCardService;
  private readonly budgets: BudgetService;
  private readonly reminders: ReminderService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    private readonly port: NotificationPort,
    now: () => number = () => Date.now(),
  ) {
    this.cards = new CreditCardService(db, files, now);
    this.budgets = new BudgetService(db, now);
    this.reminders = new ReminderService(db, now);
  }

  permission(): Promise<NotificationPermission> {
    return this.port.permission();
  }

  requestPermission(): Promise<NotificationPermission> {
    return this.port.requestPermission();
  }

  /** Due dates of card bills: the latest statement while it is unpaid, and the next one if spent on. */
  private async cardDueDates(today: string): Promise<string[]> {
    const dates: string[] = [];
    const cards = (await new AccountRepository(this.db).list()).filter(
      (a) => a.kind === 'credit_card' && a.isActive && a.statementDay !== null && a.dueDay !== null,
    );
    for (const card of cards) {
      const summary = await this.cards.summary(card.id, today);
      const latest = summary.latest;
      if (latest && latest.remaining > 0 && latest.statement.dueDate >= today)
        dates.push(latest.statement.dueDate);
      if (summary.unbilled > 0 && card.statementDay !== null && card.dueDay !== null)
        dates.push(dueDateFor(firstStatementOnOrAfter(today, card.statementDay), card.dueDay));
    }
    return dates;
  }

  private async recurringDates(today: string): Promise<string[]> {
    const until = dayjs(today).add(HORIZON_DAYS, 'day').format('YYYY-MM-DD');
    const dates: string[] = [];
    for (const rule of await new RecurringRepository(this.db).rules()) {
      if (!rule.isEnabled) continue;
      dates.push(
        ...occurrencesUntil(
          { frequency: rule.frequency, every: rule.every, startDate: rule.startDate, endDate: rule.endDate },
          rule.nextIndex,
          until,
        ).filter((d) => d >= today),
      );
    }
    return dates;
  }

  /** What would be scheduled now. */
  async plan(today: string): Promise<PlannedNotification[]> {
    const preferences = await this.reminders.preferences();
    if (!preferences.enabled) return [];
    const reminders = (await this.reminders.list()).filter((r) => r.isEnabled && r.completedAt === null);
    return planNotifications({
      today,
      horizonDays: HORIZON_DAYS,
      preferences,
      cardDueDates: preferences.cardDue ? await this.cardDueDates(today) : [],
      recurringDates: preferences.recurring ? await this.recurringDates(today) : [],
      reminders,
    });
  }

  /** Replaces the device's scheduled notifications with the current plan. */
  async sync(today: string): Promise<void> {
    await this.port.replaceScheduled(await this.plan(today));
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
    const level = crossings.some((c) => c.level === 'exceeded') ? 'exceeded' : 'warning';
    await this.port.showNow(BUDGET_NOTIFICATION[level]);
    return crossings.length;
  }
}
