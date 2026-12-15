import { migration0003 } from './0003-accounts-transactions';
import { migration0005 } from './0005-investments';
import type { Migration } from './types';

function statement(migration: Migration, marker: string): string {
  const found = migration.statements.find((s) => s.includes(marker));
  if (!found) throw new Error(`Statement not found: ${marker}`);
  return found;
}

/** Applies a text change that must happen exactly once, so a mistake fails loudly. */
function change(text: string, from: string, to: string): string {
  const at = text.indexOf(from);
  if (at < 0 || text.includes(from, at + 1)) throw new Error(`Expected exactly one: ${from}`);
  return text.replace(from, to);
}

const CATEGORY_UPDATE_TRIGGER = statement(migration0003, 'CREATE TRIGGER trg_categories_parent_valid_update');

/** Migration 5's transactions table, with loan events added. */
let TRANSACTIONS = statement(migration0005, 'CREATE TABLE transactions_new');
TRANSACTIONS = change(TRANSACTIONS, `'investment', 'settlement'`, `'investment', 'settlement', 'loan'`);
TRANSACTIONS = change(
  TRANSACTIONS,
  'person_id INTEGER NULL REFERENCES people (id) ON DELETE RESTRICT,',
  `person_id INTEGER NULL REFERENCES people (id) ON DELETE RESTRICT,
      loan_id INTEGER NULL REFERENCES loans (id) ON DELETE RESTRICT,
      loan_action TEXT NULL CHECK (loan_action IS NULL OR loan_action IN ('borrow', 'repay', 'interest')),`,
);
TRANSACTIONS = change(
  TRANSACTIONS,
  `CHECK ((type = 'settlement') = (person_id IS NOT NULL)),`,
  `CHECK ((type = 'settlement') = (person_id IS NOT NULL)),
      CHECK ((type = 'loan') = (loan_id IS NOT NULL AND loan_action IS NOT NULL)),`,
);
TRANSACTIONS = change(
  TRANSACTIONS,
  `(type = 'investment' AND investment_action IN ('buy', 'opening', 'sell', 'withdraw'))`,
  `(type = 'investment' AND investment_action IN ('buy', 'opening', 'sell', 'withdraw')) OR
        (type = 'loan' AND loan_action IN ('borrow', 'repay'))`,
);

const COLUMNS = `id, type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
  category_id, payment_method_id, refund_of_transaction_id, charge_kind, investment_id, investment_action,
  units_milli, realized_gain_paise, person_id, description, merchant, notes, created_at, updated_at`;

/**
 * Phase 10: money borrowed (MASTER_REQUIREMENTS §7 "Borrowing", §16 "Loans payable").
 *
 * Each loan taken owns one liability ledger account (subtype payable), whose balance is what is
 * still owed. Its events are transactions of type 'loan': borrowing (money in, not income),
 * repaying principal (money out, not an expense) and interest paid (an expense with a category).
 * The transactions table is rebuilt with SQLite's documented procedure, as in migrations 4 and 5.
 */
export const migration0008: Migration = {
  version: 8,
  name: 'loans',
  rebuildsTables: true,
  statements: [
    `CREATE TABLE loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lender TEXT NOT NULL CHECK (length(trim(lender)) BETWEEN 1 AND 100),
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 200),
      ledger_account_id INTEGER NOT NULL UNIQUE REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      borrowed_on TEXT NOT NULL CHECK (date(borrowed_on) IS borrowed_on),
      interest_rate_bps INTEGER NULL CHECK (interest_rate_bps IS NULL OR interest_rate_bps BETWEEN 0 AND 10000),
      due_date TEXT NULL CHECK (due_date IS NULL OR date(due_date) IS due_date),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
      closed_on TEXT NULL CHECK (closed_on IS NULL OR date(closed_on) IS closed_on),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((status = 'closed') = (closed_on IS NOT NULL))
    )`,
    'CREATE INDEX idx_loans_status ON loans (status)',

    'DROP TRIGGER trg_categories_parent_valid_update',
    TRANSACTIONS,
    `INSERT INTO transactions_new (${COLUMNS}) SELECT ${COLUMNS} FROM transactions`,
    'DROP TABLE transactions',
    'ALTER TABLE transactions_new RENAME TO transactions',
    'CREATE INDEX idx_transactions_date ON transactions (status, transaction_date DESC, id DESC)',
    'CREATE INDEX idx_transactions_account ON transactions (account_id, transaction_date)',
    'CREATE INDEX idx_transactions_to_account ON transactions (to_account_id, transaction_date) WHERE to_account_id IS NOT NULL',
    'CREATE INDEX idx_transactions_category ON transactions (category_id, transaction_date)',
    'CREATE INDEX idx_transactions_payment_method ON transactions (payment_method_id, transaction_date)',
    'CREATE INDEX idx_transactions_refund_of ON transactions (refund_of_transaction_id) WHERE refund_of_transaction_id IS NOT NULL',
    'CREATE INDEX idx_transactions_investment ON transactions (investment_id, transaction_date) WHERE investment_id IS NOT NULL',
    'CREATE INDEX idx_transactions_person ON transactions (person_id) WHERE person_id IS NOT NULL',
    'CREATE INDEX idx_transactions_loan ON transactions (loan_id, transaction_date) WHERE loan_id IS NOT NULL',
    CATEGORY_UPDATE_TRIGGER,
  ],
};
