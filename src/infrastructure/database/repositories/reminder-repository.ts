import type { ReminderRepeat } from '@/domain/reminders/notifications';
import type { SqlExecutor, SqlRow } from '../driver';
import { DatabaseError } from '../driver';
import { readInteger, readNullableString, readString } from '../rows';

export interface ReminderRecord {
  id: number;
  title: string;
  notes: string | null;
  dueDate: string;
  repeat: ReminderRepeat;
  daysBefore: number;
  isEnabled: boolean;
  completedAt: string | null;
}

export interface ReminderFields {
  title: string;
  notes: string | null;
  dueDate: string;
  repeat: ReminderRepeat;
  daysBefore: number;
}

const REPEATS: readonly ReminderRepeat[] = ['none', 'weekly', 'monthly', 'yearly'];

function toRecord(row: SqlRow): ReminderRecord {
  const repeat = REPEATS.find((r) => r === readString(row, 'repeat'));
  if (!repeat) throw new DatabaseError('Unexpected reminder repeat.');
  return {
    id: readInteger(row, 'id'),
    title: readString(row, 'title'),
    notes: readNullableString(row, 'notes'),
    dueDate: readString(row, 'due_date'),
    repeat,
    daysBefore: readInteger(row, 'days_before'),
    isEnabled: readInteger(row, 'is_enabled') === 1,
    completedAt: readNullableString(row, 'completed_at'),
  };
}

const COLUMNS = 'id, title, notes, due_date, repeat, days_before, is_enabled, completed_at';

export class ReminderRepository {
  constructor(private readonly db: SqlExecutor) {}

  /** Open reminders first, by due date; completed ones last. */
  async list(): Promise<ReminderRecord[]> {
    return (
      await this.db.query(`SELECT ${COLUMNS} FROM reminders ORDER BY completed_at IS NOT NULL, due_date, id`)
    ).map(toRecord);
  }

  async get(id: number): Promise<ReminderRecord | null> {
    const [row] = await this.db.query(`SELECT ${COLUMNS} FROM reminders WHERE id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  async insert(f: ReminderFields, now: string): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO reminders (title, notes, due_date, repeat, days_before, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [f.title, f.notes, f.dueDate, f.repeat, f.daysBefore, now, now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The reminder was not saved.');
    return result.lastInsertId;
  }

  async update(id: number, f: ReminderFields, now: string): Promise<void> {
    await this.db.run(
      `UPDATE reminders SET title = ?, notes = ?, due_date = ?, repeat = ?, days_before = ?,
       completed_at = NULL, updated_at = ? WHERE id = ?`,
      [f.title, f.notes, f.dueDate, f.repeat, f.daysBefore, now, id],
    );
  }

  async setEnabled(id: number, enabled: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE reminders SET is_enabled = ?, updated_at = ? WHERE id = ?', [
      enabled ? 1 : 0,
      now,
      id,
    ]);
  }

  async setDueDate(id: number, dueDate: string, now: string): Promise<void> {
    await this.db.run('UPDATE reminders SET due_date = ?, updated_at = ? WHERE id = ?', [dueDate, now, id]);
  }

  async complete(id: number, now: string): Promise<void> {
    await this.db.run('UPDATE reminders SET completed_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
  }

  async delete(id: number): Promise<void> {
    await this.db.run('DELETE FROM reminders WHERE id = ?', [id]);
  }
}
