import type { AccountKind, BankAccountType } from '@/domain/transactions/types';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface AccountRecord {
  id: number;
  ledgerAccountId: number;
  kind: AccountKind;
  name: string;
  bankName: string | null;
  accountType: BankAccountType | 'cash' | 'credit_card';
  identifier: string | null;
  openingBalance: number;
  openingDate: string;
  openingEntryId: number | null;
  notes: string | null;
  isActive: boolean;
  creditLimit: number | null;
  statementDay: number | null;
  dueDay: number | null;
  paymentSourceAccountId: number | null;
}

export interface AccountWrite {
  kind: AccountKind;
  name: string;
  bankName: string | null;
  accountType: BankAccountType | 'cash' | 'credit_card';
  identifier: string | null;
  openingBalance: number;
  openingDate: string;
  notes: string | null;
  creditLimit: number | null;
  statementDay: number | null;
  dueDay: number | null;
  paymentSourceAccountId: number | null;
}

const COLUMNS =
  'id, ledger_account_id, kind, name, bank_name, account_type, identifier, opening_balance_paise, opening_date, opening_entry_id, notes, is_active, credit_limit_paise, statement_day, due_day, payment_source_account_id';

function toRecord(row: SqlRow): AccountRecord {
  const kind = readString(row, 'kind');
  const type = readString(row, 'account_type');
  if (kind !== 'bank' && kind !== 'cash' && kind !== 'credit_card')
    throw new DatabaseError('Unexpected account kind.');
  const accountType = (['savings', 'current', 'salary', 'other', 'cash', 'credit_card'] as const).find(
    (t) => t === type,
  );
  if (!accountType) throw new DatabaseError('Unexpected account type.');
  return {
    id: readInteger(row, 'id'),
    ledgerAccountId: readInteger(row, 'ledger_account_id'),
    kind,
    name: readString(row, 'name'),
    bankName: readNullableString(row, 'bank_name'),
    accountType,
    identifier: readNullableString(row, 'identifier'),
    openingBalance: readInteger(row, 'opening_balance_paise'),
    openingDate: readString(row, 'opening_date'),
    openingEntryId: readNullableInteger(row, 'opening_entry_id'),
    notes: readNullableString(row, 'notes'),
    isActive: readInteger(row, 'is_active') === 1,
    creditLimit: readNullableInteger(row, 'credit_limit_paise'),
    statementDay: readNullableInteger(row, 'statement_day'),
    dueDay: readNullableInteger(row, 'due_day'),
    paymentSourceAccountId: readNullableInteger(row, 'payment_source_account_id'),
  };
}

export class AccountRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insert(
    input: AccountWrite & { ledgerAccountId: number; openingEntryId: number | null; now: string },
  ): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO accounts (ledger_account_id, kind, name, bank_name, account_type, identifier, opening_balance_paise,
         opening_date, opening_entry_id, notes, is_active, sort_order, created_at, updated_at,
         credit_limit_paise, statement_day, due_day, payment_source_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM accounts), ?, ?, ?, ?, ?, ?)`,
      [
        input.ledgerAccountId,
        input.kind,
        input.name,
        input.bankName,
        input.accountType,
        input.identifier,
        input.openingBalance,
        input.openingDate,
        input.openingEntryId,
        input.notes,
        input.now,
        input.now,
        input.creditLimit,
        input.statementDay,
        input.dueDay,
        input.paymentSourceAccountId,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The account was not saved.');
    return result.lastInsertId;
  }

  async update(
    id: number,
    input: Omit<AccountWrite, 'kind'> & { openingEntryId: number | null; now: string },
  ): Promise<void> {
    await this.db.run(
      `UPDATE accounts SET name = ?, bank_name = ?, account_type = ?, identifier = ?, opening_balance_paise = ?,
         opening_date = ?, opening_entry_id = ?, notes = ?, updated_at = ?, credit_limit_paise = ?, statement_day = ?,
         due_day = ?, payment_source_account_id = ? WHERE id = ?`,
      [
        input.name,
        input.bankName,
        input.accountType,
        input.identifier,
        input.openingBalance,
        input.openingDate,
        input.openingEntryId,
        input.notes,
        input.now,
        input.creditLimit,
        input.statementDay,
        input.dueDay,
        input.paymentSourceAccountId,
        id,
      ],
    );
  }

  async setActive(id: number, active: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE accounts SET is_active = ?, updated_at = ? WHERE id = ?', [
      active ? 1 : 0,
      now,
      id,
    ]);
  }

  async get(id: number): Promise<AccountRecord | null> {
    const [row] = await this.db.query(`SELECT ${COLUMNS} FROM accounts WHERE id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  async list(): Promise<AccountRecord[]> {
    return (
      await this.db.query(`SELECT ${COLUMNS} FROM accounts ORDER BY is_active DESC, sort_order, id`)
    ).map(toRecord);
  }

  async nameTaken(name: string, exceptId?: number): Promise<boolean> {
    const rows = await this.db.query(
      'SELECT id FROM accounts WHERE lower(trim(name)) = lower(trim(?)) AND id IS NOT ?',
      [name, exceptId ?? null],
    );
    return rows.length > 0;
  }
}
