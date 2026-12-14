import type { SqlExecutor } from '../driver';
import { readString } from '../rows';

/** Key-value application settings stored inside the encrypted database. */
export class SettingsRepository {
  constructor(private readonly db: SqlExecutor) {}

  async get(key: string): Promise<string | null> {
    const [row] = await this.db.query('SELECT value FROM app_settings WHERE key = ?', [key]);
    return row ? readString(row, 'value') : null;
  }

  async set(key: string, value: string, now: string): Promise<void> {
    await this.db.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, now],
    );
  }
}
