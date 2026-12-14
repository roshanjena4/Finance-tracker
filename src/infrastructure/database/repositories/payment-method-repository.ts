import type { PaymentMethodKind } from '@/domain/transactions/types';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readString } from '../rows';

export interface PaymentMethodRecord {
  id: number;
  name: string;
  kind: PaymentMethodKind;
  defaultAccountId: number | null;
  isEnabled: boolean;
}

const KINDS: readonly PaymentMethodKind[] = [
  'cash',
  'upi',
  'debit_card',
  'bank_transfer',
  'credit_card',
  'other',
];

function toRecord(row: SqlRow): PaymentMethodRecord {
  const kind = KINDS.find((k) => k === readString(row, 'kind'));
  if (!kind) throw new DatabaseError('Unexpected payment method kind.');
  return {
    id: readInteger(row, 'id'),
    name: readString(row, 'name'),
    kind,
    defaultAccountId: readNullableInteger(row, 'default_account_id'),
    isEnabled: readInteger(row, 'is_enabled') === 1,
  };
}

const COLUMNS = 'id, name, kind, default_account_id, is_enabled';

export class PaymentMethodRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<PaymentMethodRecord[]> {
    return (await this.db.query(`SELECT ${COLUMNS} FROM payment_methods ORDER BY sort_order, id`)).map(
      toRecord,
    );
  }

  async get(id: number): Promise<PaymentMethodRecord | null> {
    const [row] = await this.db.query(`SELECT ${COLUMNS} FROM payment_methods WHERE id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  async insert(input: {
    name: string;
    kind: PaymentMethodKind;
    defaultAccountId: number | null;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO payment_methods (name, kind, default_account_id, is_enabled, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, 1, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM payment_methods), ?, ?)`,
      [input.name, input.kind, input.defaultAccountId, input.now, input.now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The payment method was not saved.');
    return result.lastInsertId;
  }

  async update(
    id: number,
    input: { name: string; defaultAccountId: number | null; now: string },
  ): Promise<void> {
    await this.db.run(
      'UPDATE payment_methods SET name = ?, default_account_id = ?, updated_at = ? WHERE id = ?',
      [input.name, input.defaultAccountId, input.now, id],
    );
  }

  async setEnabled(id: number, enabled: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE payment_methods SET is_enabled = ?, updated_at = ? WHERE id = ?', [
      enabled ? 1 : 0,
      now,
      id,
    ]);
  }

  async nameTaken(name: string, exceptId?: number): Promise<boolean> {
    const rows = await this.db.query(
      'SELECT id FROM payment_methods WHERE lower(trim(name)) = lower(trim(?)) AND id IS NOT ?',
      [name, exceptId ?? null],
    );
    return rows.length > 0;
  }
}
