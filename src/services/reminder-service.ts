import { isCalendarDate } from '@/domain/recurring/schedule';
import {
  isDaysBefore,
  nextReminderDate,
  parsePreferences,
  REMINDER_REPEATS,
  type NotificationPreferences,
  type ReminderRepeat,
} from '@/domain/reminders/notifications';
import { cleanText } from '@/domain/transactions/validation';
import type { SqlDriver } from '@/infrastructure/database/driver';
import {
  ReminderRepository,
  type ReminderRecord,
} from '@/infrastructure/database/repositories/reminder-repository';
import { SettingsRepository } from '@/infrastructure/database/repositories/settings-repository';

export type { ReminderRecord } from '@/infrastructure/database/repositories/reminder-repository';

export const NOTIFICATION_SETTINGS_KEY = 'notifications';

export class ReminderError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid' | 'not-found',
  ) {
    super(message);
    this.name = 'ReminderError';
  }
}

export interface ReminderInput {
  title: string;
  notes?: string | undefined;
  dueDate: string;
  repeat: ReminderRepeat;
  daysBefore: number;
}

/** The person's own reminders, and which notifications they want (MASTER_REQUIREMENTS §5.17). */
export class ReminderService {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private fields(input: ReminderInput) {
    const title = input.title.trim();
    if (title.length < 1 || title.length > 80)
      throw new ReminderError('Give the reminder a title (up to 80 characters).', 'invalid');
    if (!isCalendarDate(input.dueDate)) throw new ReminderError('Choose a valid date.', 'invalid');
    if (!REMINDER_REPEATS.includes(input.repeat))
      throw new ReminderError('Choose how it repeats.', 'invalid');
    if (!isDaysBefore(input.daysBefore)) throw new ReminderError('Remind 0 to 30 days before.', 'invalid');
    const notes = cleanText(input.notes) ?? null;
    if (notes !== null && notes.length > 500)
      throw new ReminderError('Notes can be up to 500 characters.', 'invalid');
    return { title, notes, dueDate: input.dueDate, repeat: input.repeat, daysBefore: input.daysBefore };
  }

  async list(): Promise<ReminderRecord[]> {
    return new ReminderRepository(this.db).list();
  }

  async get(id: number): Promise<ReminderRecord | null> {
    return new ReminderRepository(this.db).get(id);
  }

  async create(input: ReminderInput): Promise<number> {
    const fields = this.fields(input);
    return this.db.transaction((tx) => new ReminderRepository(tx).insert(fields, this.iso()));
  }

  async update(id: number, input: ReminderInput): Promise<void> {
    const fields = this.fields(input);
    await this.db.transaction(async (tx) => {
      const repo = new ReminderRepository(tx);
      if (!(await repo.get(id))) throw new ReminderError('This reminder no longer exists.', 'not-found');
      await repo.update(id, fields, this.iso());
    });
  }

  async setEnabled(id: number, enabled: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new ReminderRepository(tx);
      if (!(await repo.get(id))) throw new ReminderError('This reminder no longer exists.', 'not-found');
      await repo.setEnabled(id, enabled, this.iso());
    });
  }

  /** A one-off reminder is completed; a repeating one moves on to its next date. */
  async markDone(id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new ReminderRepository(tx);
      const reminder = await repo.get(id);
      if (!reminder) throw new ReminderError('This reminder no longer exists.', 'not-found');
      const next = nextReminderDate(reminder);
      if (next === null) await repo.complete(id, this.iso());
      else await repo.setDueDate(id, next, this.iso());
    });
  }

  async delete(id: number): Promise<void> {
    await this.db.transaction((tx) => new ReminderRepository(tx).delete(id));
  }

  async preferences(): Promise<NotificationPreferences> {
    return parsePreferences(await new SettingsRepository(this.db).get(NOTIFICATION_SETTINGS_KEY));
  }

  async setPreferences(preferences: NotificationPreferences): Promise<void> {
    if (!isDaysBefore(preferences.cardDaysBefore))
      throw new ReminderError('Remind 0 to 30 days before.', 'invalid');
    await this.db.transaction((tx) =>
      new SettingsRepository(tx).set(NOTIFICATION_SETTINGS_KEY, JSON.stringify(preferences), this.iso()),
    );
  }
}
