import type { Migration } from './types';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Phase 3: the double-entry ledger (docs/ACCOUNTING_CONVENTIONS.md).
 *
 * Integrity is enforced by the database itself, not only by the services:
 * - An entry is inserted as a draft, given its lines, then posted. Posting is refused unless the
 *   lines sum to zero (debits = credits) and there are at least two.
 * - Posted entries and their lines can never be updated or deleted. Corrections are reversals.
 * - Only posted entries count towards balances; drafts are invisible to every report.
 */
export const migration0002: Migration = {
  version: 2,
  name: 'ledger',
  statements: [
    `CREATE TABLE ledger_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 1 AND 64),
      name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
      type TEXT NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'income', 'expense')),
      subtype TEXT NOT NULL CHECK (
        (type = 'asset' AND subtype IN ('bank', 'cash', 'receivable', 'investment', 'other_asset')) OR
        (type = 'liability' AND subtype IN ('credit_card', 'payable', 'other_liability')) OR
        (type = 'equity' AND subtype IN ('opening_balance')) OR
        (type = 'income' AND subtype IN ('income')) OR
        (type = 'expense' AND subtype IN ('expense'))
      ),
      is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE journal_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_date TEXT NOT NULL CHECK (length(entry_date) = 10 AND date(entry_date) IS entry_date),
      kind TEXT NOT NULL CHECK (kind IN (
        'opening_balance', 'income', 'expense', 'transfer', 'card_purchase', 'card_payment',
        'refund', 'lending', 'loan_repayment_received', 'borrowing', 'loan_repayment_made',
        'shared_expense', 'adjustment', 'reversal'
      )),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted')),
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 500),
      reverses_entry_id INTEGER NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      replaces_entry_id INTEGER NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      related_entry_id INTEGER NULL REFERENCES journal_entries (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      posted_at TEXT NULL,
      CHECK ((status = 'posted') = (posted_at IS NOT NULL)),
      CHECK ((kind = 'reversal') = (reverses_entry_id IS NOT NULL)),
      CHECK (reverses_entry_id IS NULL OR reverses_entry_id <> id),
      CHECK (replaces_entry_id IS NULL OR replaces_entry_id <> id)
    )`,
    `CREATE TABLE journal_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL REFERENCES journal_entries (id) ON DELETE CASCADE,
      line_no INTEGER NOT NULL CHECK (line_no >= 1),
      ledger_account_id INTEGER NOT NULL REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise <> 0
        AND amount_paise BETWEEN -9999999999999 AND 9999999999999
      ),
      memo TEXT NULL CHECK (memo IS NULL OR length(memo) <= 200),
      UNIQUE (entry_id, line_no)
    )`,
    `CREATE INDEX idx_journal_lines_account ON journal_lines (ledger_account_id, entry_id)`,
    `CREATE INDEX idx_journal_entries_date ON journal_entries (status, entry_date, id)`,
    `CREATE INDEX idx_journal_entries_related ON journal_entries (related_entry_id) WHERE related_entry_id IS NOT NULL`,

    // An entry is born a draft.
    `CREATE TRIGGER trg_journal_entries_insert_as_draft
      BEFORE INSERT ON journal_entries WHEN NEW.status <> 'draft'
      BEGIN SELECT RAISE(ABORT, 'ledger: entries must be inserted as drafts'); END`,
    // A reversal can only point at a posted entry that is not itself a reversal.
    `CREATE TRIGGER trg_journal_entries_reversal_target
      BEFORE INSERT ON journal_entries WHEN NEW.reverses_entry_id IS NOT NULL
      BEGIN
        SELECT RAISE(ABORT, 'ledger: only a posted, non-reversal entry can be reversed')
        WHERE NOT EXISTS (
          SELECT 1 FROM journal_entries
          WHERE id = NEW.reverses_entry_id AND status = 'posted' AND kind <> 'reversal'
        );
      END`,
    // Posting checks balance and line count.
    `CREATE TRIGGER trg_journal_entries_post_balanced
      BEFORE UPDATE OF status ON journal_entries
      WHEN OLD.status = 'draft' AND NEW.status = 'posted'
      BEGIN
        SELECT RAISE(ABORT, 'ledger: entry needs at least two lines')
        WHERE (SELECT COUNT(*) FROM journal_lines WHERE entry_id = NEW.id) < 2;
        SELECT RAISE(ABORT, 'ledger: debits and credits do not balance')
        WHERE (SELECT SUM(amount_paise) FROM journal_lines WHERE entry_id = NEW.id) <> 0;
      END`,
    // Posted entries are permanent.
    `CREATE TRIGGER trg_journal_entries_posted_immutable
      BEFORE UPDATE ON journal_entries WHEN OLD.status = 'posted'
      BEGIN SELECT RAISE(ABORT, 'ledger: posted entries cannot be changed'); END`,
    `CREATE TRIGGER trg_journal_entries_posted_undeletable
      BEFORE DELETE ON journal_entries WHEN OLD.status = 'posted'
      BEGIN SELECT RAISE(ABORT, 'ledger: posted entries cannot be deleted'); END`,
    `CREATE TRIGGER trg_journal_lines_insert_draft_only
      BEFORE INSERT ON journal_lines
      WHEN (SELECT status FROM journal_entries WHERE id = NEW.entry_id) IS NOT 'draft'
      BEGIN SELECT RAISE(ABORT, 'ledger: lines can only be added to a draft entry'); END`,
    `CREATE TRIGGER trg_journal_lines_posted_immutable
      BEFORE UPDATE ON journal_lines
      WHEN (SELECT status FROM journal_entries WHERE id = OLD.entry_id) = 'posted'
      BEGIN SELECT RAISE(ABORT, 'ledger: lines of a posted entry cannot be changed'); END`,
    `CREATE TRIGGER trg_journal_lines_posted_undeletable
      BEFORE DELETE ON journal_lines
      WHEN (SELECT status FROM journal_entries WHERE id = OLD.entry_id) = 'posted'
      BEGIN SELECT RAISE(ABORT, 'ledger: lines of a posted entry cannot be deleted'); END`,
    // An account's type decides the meaning of every line on it, so it is fixed once used.
    `CREATE TRIGGER trg_ledger_accounts_type_fixed
      BEFORE UPDATE OF type, subtype ON ledger_accounts
      WHEN (NEW.type IS NOT OLD.type OR NEW.subtype IS NOT OLD.subtype)
        AND EXISTS (SELECT 1 FROM journal_lines WHERE ledger_account_id = OLD.id)
      BEGIN SELECT RAISE(ABORT, 'ledger: an account with entries cannot change type'); END`,

    // System accounts every book needs.
    `INSERT INTO ledger_accounts (code, name, type, subtype, is_system, created_at, updated_at) VALUES
      ('equity:opening-balances', 'Opening balances', 'equity', 'opening_balance', 1, ${NOW}, ${NOW}),
      ('income:general', 'Income', 'income', 'income', 1, ${NOW}, ${NOW}),
      ('expense:general', 'Expenses', 'expense', 'expense', 1, ${NOW}, ${NOW})`,
  ],
};
