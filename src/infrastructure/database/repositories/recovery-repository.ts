import type { SqlExecutor } from '../driver';
import { readInteger, readNullableString, readString } from '../rows';

export interface RecoveryConfiguration {
  escrowVersion: number;
  createdAt: string;
  confirmedAt: string | null;
}

export class RecoveryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async get(): Promise<RecoveryConfiguration | null> {
    const [row] = await this.db.query(
      'SELECT escrow_version, created_at, confirmed_at FROM recovery_configuration WHERE id = 1',
    );
    if (!row) return null;
    return {
      escrowVersion: readInteger(row, 'escrow_version'),
      createdAt: readString(row, 'created_at'),
      confirmedAt: readNullableString(row, 'confirmed_at'),
    };
  }

  async create(escrowVersion: number, now: string): Promise<void> {
    await this.db.run(
      'INSERT INTO recovery_configuration (id, escrow_version, created_at, confirmed_at) VALUES (1, ?, ?, NULL)',
      [escrowVersion, now],
    );
  }

  async confirm(now: string): Promise<void> {
    await this.db.run('UPDATE recovery_configuration SET confirmed_at = ? WHERE id = 1', [now]);
  }
}
