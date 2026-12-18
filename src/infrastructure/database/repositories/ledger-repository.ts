import type {
  AccountSubtype,
  AccountType,
  EntryKind,
  JournalLine,
  LedgerAccountId,
  LedgerDate,
} from '@/domain/accounting/types';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface LedgerAccount {
  id: LedgerAccountId;
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
  isSystem: boolean;
  isActive: boolean;
}

export interface JournalEntry {
  id: number;
  date: LedgerDate;
  kind: EntryKind;
  status: 'draft' | 'posted';
  description: string | null;
  reversesEntryId: number | null;
  replacesEntryId: number | null;
  relatedEntryId: number | null;
  createdAt: string;
  postedAt: string | null;
  lines: JournalLine[];
}

const ACCOUNT_TYPES: readonly AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
const SUBTYPES: readonly AccountSubtype[] = [
  'bank',
  'cash',
  'receivable',
  'investment',
  'other_asset',
  'credit_card',
  'payable',
  'other_liability',
  'opening_balance',
  'income',
  'expense',
];
const KINDS: readonly EntryKind[] = [
  'opening_balance',
  'income',
  'expense',
  'transfer',
  'card_purchase',
  'card_payment',
  'refund',
  'lending',
  'loan_repayment_received',
  'borrowing',
  'loan_repayment_made',
  'shared_expense',
  'adjustment',
  'reversal',
];

function oneOf<T extends string>(row: SqlRow, column: string, allowed: readonly T[]): T {
  const value = readString(row, column);
  const match = allowed.find((a) => a === value);
  if (match === undefined) throw new DatabaseError(`Unexpected value in ${column}.`);
  return match;
}

function toAccount(row: SqlRow): LedgerAccount {
  return {
    id: readInteger(row, 'id'),
    code: readString(row, 'code'),
    name: readString(row, 'name'),
    type: oneOf(row, 'type', ACCOUNT_TYPES),
    subtype: oneOf(row, 'subtype', SUBTYPES),
    isSystem: readInteger(row, 'is_system') === 1,
    isActive: readInteger(row, 'is_active') === 1,
  };
}

const ACCOUNT_COLUMNS = 'id, code, name, type, subtype, is_system, is_active';

/** Ledger accounts, journal entries and lines. Balances only ever count posted entries. */
export class LedgerRepository {
  constructor(private readonly db: SqlExecutor) {}

  async createAccount(input: {
    code: string;
    name: string;
    type: AccountType;
    subtype: AccountSubtype;
    now: string;
  }): Promise<LedgerAccountId> {
    const result = await this.db.run(
      'INSERT INTO ledger_accounts (code, name, type, subtype, is_system, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, ?, ?)',
      [input.code, input.name, input.type, input.subtype, input.now, input.now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The account was not created.');
    return result.lastInsertId;
  }

  async setActive(id: LedgerAccountId, active: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE ledger_accounts SET is_active = ?, updated_at = ? WHERE id = ?', [
      active ? 1 : 0,
      now,
      id,
    ]);
  }

  async rename(id: LedgerAccountId, name: string, now: string): Promise<void> {
    await this.db.run('UPDATE ledger_accounts SET name = ?, updated_at = ? WHERE id = ?', [name, now, id]);
  }

  async getAccount(id: LedgerAccountId): Promise<LedgerAccount | null> {
    const [row] = await this.db.query(`SELECT ${ACCOUNT_COLUMNS} FROM ledger_accounts WHERE id = ?`, [id]);
    return row ? toAccount(row) : null;
  }

  async getAccountByCode(code: string): Promise<LedgerAccount | null> {
    const [row] = await this.db.query(`SELECT ${ACCOUNT_COLUMNS} FROM ledger_accounts WHERE code = ?`, [
      code,
    ]);
    return row ? toAccount(row) : null;
  }

  async listAccounts(): Promise<LedgerAccount[]> {
    return (
      await this.db.query(`SELECT ${ACCOUNT_COLUMNS} FROM ledger_accounts ORDER BY type, name, id`)
    ).map(toAccount);
  }

  async insertDraft(input: {
    date: LedgerDate;
    kind: EntryKind;
    description: string | null;
    reversesEntryId: number | null;
    replacesEntryId: number | null;
    relatedEntryId: number | null;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO journal_entries
        (entry_date, kind, status, description, reverses_entry_id, replaces_entry_id, related_entry_id, created_at, posted_at)
       VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, NULL)`,
      [
        input.date,
        input.kind,
        input.description,
        input.reversesEntryId,
        input.replacesEntryId,
        input.relatedEntryId,
        input.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The entry was not created.');
    return result.lastInsertId;
  }

  async insertLines(entryId: number, lines: readonly JournalLine[]): Promise<void> {
    let lineNo = 0;
    for (const line of lines) {
      lineNo += 1;
      await this.db.run(
        'INSERT INTO journal_lines (entry_id, line_no, ledger_account_id, amount_paise, memo) VALUES (?, ?, ?, ?, ?)',
        [entryId, lineNo, line.accountId, line.amount, line.memo ?? null],
      );
    }
  }

  /** Posting is checked by the database: it refuses unless debits equal credits. */
  async post(entryId: number, now: string): Promise<void> {
    const result = await this.db.run(
      "UPDATE journal_entries SET status = 'posted', posted_at = ? WHERE id = ? AND status = 'draft'",
      [now, entryId],
    );
    if (result.changes !== 1) throw new DatabaseError('The entry could not be posted.');
  }

  async getEntry(id: number): Promise<JournalEntry | null> {
    const [row] = await this.db.query(
      `SELECT id, entry_date, kind, status, description, reverses_entry_id, replaces_entry_id, related_entry_id, created_at, posted_at
       FROM journal_entries WHERE id = ?`,
      [id],
    );
    if (!row) return null;
    const lines = await this.db.query(
      'SELECT ledger_account_id, amount_paise, memo FROM journal_lines WHERE entry_id = ? ORDER BY line_no',
      [id],
    );
    return {
      id: readInteger(row, 'id'),
      date: readString(row, 'entry_date'),
      kind: oneOf(row, 'kind', KINDS),
      status: oneOf(row, 'status', ['draft', 'posted'] as const),
      description: readNullableString(row, 'description'),
      reversesEntryId: readNullableInteger(row, 'reverses_entry_id'),
      replacesEntryId: readNullableInteger(row, 'replaces_entry_id'),
      relatedEntryId: readNullableInteger(row, 'related_entry_id'),
      createdAt: readString(row, 'created_at'),
      postedAt: readNullableString(row, 'posted_at'),
      lines: lines.map((line) => {
        const memo = readNullableString(line, 'memo');
        return {
          accountId: readInteger(line, 'ledger_account_id'),
          amount: readInteger(line, 'amount_paise'),
          ...(memo !== null ? { memo } : {}),
        };
      }),
    };
  }

  async reversalOf(entryId: number): Promise<number | null> {
    const [row] = await this.db.query('SELECT id FROM journal_entries WHERE reverses_entry_id = ?', [
      entryId,
    ]);
    return row ? readInteger(row, 'id') : null;
  }

  /**
   * Raw (debit-positive) sum of an account's posted lines, optionally up to and including a date.
   * SQLite sums 64-bit integers exactly; the result is checked to be a safe integer.
   */
  async rawBalance(accountId: LedgerAccountId, asOf?: LedgerDate): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(l.amount_paise), 0) AS total
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
       WHERE l.ledger_account_id = ? AND e.status = 'posted' AND (? IS NULL OR e.entry_date <= ?)`,
      [accountId, asOf ?? null, asOf ?? null],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  /** Raw (debit-positive) totals of an account's posted lines per day, oldest first. */
  async dailyTotals(accountId: LedgerAccountId): Promise<{ date: LedgerDate; total: number }[]> {
    const rows = await this.db.query(
      `SELECT e.entry_date AS day, SUM(l.amount_paise) AS total
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
       WHERE l.ledger_account_id = ? AND e.status = 'posted'
       GROUP BY e.entry_date ORDER BY e.entry_date`,
      [accountId],
    );
    return rows.map((row) => ({ date: readString(row, 'day'), total: readInteger(row, 'total') }));
  }

  /** Raw sums for every account (posted only), optionally within a date range (inclusive). */
  async rawBalances(
    range: { from?: LedgerDate; to?: LedgerDate } = {},
  ): Promise<Map<LedgerAccountId, number>> {
    const rows = await this.db.query(
      `SELECT l.ledger_account_id AS account_id, SUM(l.amount_paise) AS total
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
       WHERE e.status = 'posted'
         AND (? IS NULL OR e.entry_date >= ?)
         AND (? IS NULL OR e.entry_date <= ?)
       GROUP BY l.ledger_account_id`,
      [range.from ?? null, range.from ?? null, range.to ?? null, range.to ?? null],
    );
    return new Map(rows.map((row) => [readInteger(row, 'account_id'), readInteger(row, 'total')]));
  }
}
