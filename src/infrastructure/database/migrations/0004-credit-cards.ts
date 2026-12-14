import { migration0003 } from './0003-accounts-transactions';
import type { Migration } from './types';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const MAX = '9999999999999';

function statementFrom0003(marker: string): string {
  const found = migration0003.statements.find((s) => s.includes(marker));
  if (!found) throw new Error(`Migration 3 statement not found: ${marker}`);
  return found;
}

/** The category trigger refers to `transactions`; it is dropped and recreated around the rebuild. */
const CATEGORY_UPDATE_TRIGGER = statementFrom0003('CREATE TRIGGER trg_categories_parent_valid_update');

/**
 * Phase 5: credit cards (MASTER_REQUIREMENTS §10).
 *
 * A credit card is an account (kind credit_card) backed by a liability ledger account, so a card
 * purchase is simply an expense paid from the card. SQLite cannot change CHECK constraints in
 * place, so accounts, payment_methods and transactions are rebuilt with SQLite's documented
 * procedure (foreign keys off, copy, drop, rename, foreign_key_check before commit).
 *
 * Statements, EMI plans and reward points are new tables. Statement totals are never stored:
 * they are calculated from the ledger, so they can never drift from it.
 */
export const migration0004: Migration = {
  version: 4,
  name: 'credit-cards',
  rebuildsTables: true,
  statements: [
    'DROP TRIGGER trg_categories_parent_valid_update',

    // accounts: + credit_card kind and card fields.
    `CREATE TABLE accounts_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ledger_account_id INTEGER NOT NULL UNIQUE REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('bank', 'cash', 'credit_card')),
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
      bank_name TEXT NULL CHECK (bank_name IS NULL OR length(bank_name) BETWEEN 1 AND 60),
      account_type TEXT NOT NULL CHECK (
        (kind = 'bank' AND account_type IN ('savings', 'current', 'salary', 'other')) OR
        (kind = 'cash' AND account_type = 'cash') OR
        (kind = 'credit_card' AND account_type = 'credit_card')
      ),
      identifier TEXT NULL CHECK (identifier IS NULL OR length(identifier) BETWEEN 1 AND 40),
      opening_balance_paise INTEGER NOT NULL CHECK (
        typeof(opening_balance_paise) = 'integer' AND opening_balance_paise BETWEEN -${MAX} AND ${MAX}
      ),
      opening_date TEXT NOT NULL CHECK (date(opening_date) IS opening_date),
      opening_entry_id INTEGER NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 500),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      credit_limit_paise INTEGER NULL CHECK (
        credit_limit_paise IS NULL OR (typeof(credit_limit_paise) = 'integer' AND credit_limit_paise BETWEEN 1 AND ${MAX})
      ),
      statement_day INTEGER NULL CHECK (statement_day IS NULL OR statement_day BETWEEN 1 AND 31),
      due_day INTEGER NULL CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
      payment_source_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE SET NULL,
      CHECK ((opening_balance_paise = 0) = (opening_entry_id IS NULL)),
      CHECK ((kind = 'credit_card') = (credit_limit_paise IS NOT NULL AND statement_day IS NOT NULL AND due_day IS NOT NULL)),
      CHECK (kind = 'credit_card' OR payment_source_account_id IS NULL),
      CHECK (payment_source_account_id IS NULL OR payment_source_account_id <> id)
    )`,
    `INSERT INTO accounts_new (id, ledger_account_id, kind, name, bank_name, account_type, identifier, opening_balance_paise,
       opening_date, opening_entry_id, notes, is_active, sort_order, created_at, updated_at)
     SELECT id, ledger_account_id, kind, name, bank_name, account_type, identifier, opening_balance_paise,
       opening_date, opening_entry_id, notes, is_active, sort_order, created_at, updated_at FROM accounts`,
    'DROP TABLE accounts',
    'ALTER TABLE accounts_new RENAME TO accounts',
    'CREATE UNIQUE INDEX ux_accounts_name ON accounts (lower(trim(name)))',

    // payment_methods: + credit_card kind.
    `CREATE TABLE payment_methods_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
      kind TEXT NOT NULL CHECK (kind IN ('cash', 'upi', 'debit_card', 'bank_transfer', 'credit_card', 'other')),
      default_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE SET NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `INSERT INTO payment_methods_new (id, name, kind, default_account_id, is_enabled, sort_order, created_at, updated_at)
     SELECT id, name, kind, default_account_id, is_enabled, sort_order, created_at, updated_at FROM payment_methods`,
    'DROP TABLE payment_methods',
    'ALTER TABLE payment_methods_new RENAME TO payment_methods',
    'CREATE UNIQUE INDEX ux_payment_methods_name ON payment_methods (lower(trim(name)))',

    // transactions: + card_payment, card_charge, cashback.
    `CREATE TABLE transactions_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN (
        'income', 'expense', 'transfer', 'refund', 'shared_expense', 'card_payment', 'card_charge', 'cashback'
      )),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
      journal_entry_id INTEGER NOT NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      transaction_date TEXT NOT NULL CHECK (date(transaction_date) IS transaction_date),
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise > 0 AND amount_paise <= ${MAX}
      ),
      account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      to_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      category_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      payment_method_id INTEGER NOT NULL REFERENCES payment_methods (id) ON DELETE RESTRICT,
      refund_of_transaction_id INTEGER NULL REFERENCES transactions (id) ON DELETE RESTRICT,
      charge_kind TEXT NULL CHECK (charge_kind IS NULL OR charge_kind IN ('annual_fee', 'interest', 'late_fee', 'gst', 'emi_interest', 'other')),
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 200),
      merchant TEXT NULL CHECK (merchant IS NULL OR length(merchant) <= 100),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((type IN ('transfer', 'card_payment')) = (to_account_id IS NOT NULL)),
      CHECK (to_account_id IS NULL OR to_account_id <> account_id),
      CHECK ((type IN ('transfer', 'card_payment')) = (category_id IS NULL)),
      CHECK ((type = 'refund') = (refund_of_transaction_id IS NOT NULL)),
      CHECK ((type = 'card_charge') = (charge_kind IS NOT NULL))
    )`,
    `INSERT INTO transactions_new (id, type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
       category_id, payment_method_id, refund_of_transaction_id, charge_kind, description, merchant, notes, created_at, updated_at)
     SELECT id, type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
       category_id, payment_method_id, refund_of_transaction_id, NULL, description, merchant, notes, created_at, updated_at
     FROM transactions`,
    'DROP TABLE transactions',
    'ALTER TABLE transactions_new RENAME TO transactions',
    'CREATE INDEX idx_transactions_date ON transactions (status, transaction_date DESC, id DESC)',
    'CREATE INDEX idx_transactions_account ON transactions (account_id, transaction_date)',
    'CREATE INDEX idx_transactions_to_account ON transactions (to_account_id, transaction_date) WHERE to_account_id IS NOT NULL',
    'CREATE INDEX idx_transactions_category ON transactions (category_id, transaction_date)',
    'CREATE INDEX idx_transactions_payment_method ON transactions (payment_method_id, transaction_date)',
    'CREATE INDEX idx_transactions_refund_of ON transactions (refund_of_transaction_id) WHERE refund_of_transaction_id IS NOT NULL',

    CATEGORY_UPDATE_TRIGGER,

    `CREATE TABLE card_statements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      period_start TEXT NOT NULL CHECK (date(period_start) IS period_start),
      period_end TEXT NOT NULL CHECK (date(period_end) IS period_end),
      due_date TEXT NOT NULL CHECK (date(due_date) IS due_date),
      minimum_due_paise INTEGER NULL CHECK (
        minimum_due_paise IS NULL OR (typeof(minimum_due_paise) = 'integer' AND minimum_due_paise BETWEEN 0 AND ${MAX})
      ),
      reviewed_at TEXT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (card_account_id, period_end),
      CHECK (period_start <= period_end AND period_end < due_date)
    )`,
    `CREATE TABLE emi_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 100),
      principal_paise INTEGER NOT NULL CHECK (typeof(principal_paise) = 'integer' AND principal_paise BETWEEN 1 AND ${MAX}),
      months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 120),
      annual_rate_bps INTEGER NOT NULL CHECK (annual_rate_bps BETWEEN 0 AND 10000),
      gst_rate_bps INTEGER NOT NULL CHECK (gst_rate_bps BETWEEN 0 AND 5000),
      first_statement_date TEXT NOT NULL CHECK (date(first_statement_date) IS first_statement_date),
      purchase_transaction_id INTEGER NULL REFERENCES transactions (id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE emi_installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL REFERENCES emi_plans (id) ON DELETE CASCADE,
      number INTEGER NOT NULL CHECK (number >= 1),
      statement_date TEXT NOT NULL CHECK (date(statement_date) IS statement_date),
      principal_paise INTEGER NOT NULL CHECK (typeof(principal_paise) = 'integer' AND principal_paise >= 0),
      interest_paise INTEGER NOT NULL CHECK (typeof(interest_paise) = 'integer' AND interest_paise >= 0),
      gst_paise INTEGER NOT NULL CHECK (typeof(gst_paise) = 'integer' AND gst_paise >= 0),
      charge_transaction_id INTEGER NULL UNIQUE REFERENCES transactions (id) ON DELETE SET NULL,
      UNIQUE (plan_id, number)
    )`,
    'CREATE INDEX idx_emi_installments_statement ON emi_installments (statement_date)',
    `CREATE TABLE card_reward_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      entry_date TEXT NOT NULL CHECK (date(entry_date) IS entry_date),
      points INTEGER NOT NULL CHECK (typeof(points) = 'integer' AND points <> 0 AND points BETWEEN -1000000000 AND 1000000000),
      note TEXT NULL CHECK (note IS NULL OR length(note) <= 200),
      created_at TEXT NOT NULL
    )`,
    'CREATE INDEX idx_card_reward_entries_card ON card_reward_entries (card_account_id, entry_date)',

    `INSERT INTO payment_methods (name, kind, sort_order, created_at, updated_at)
     SELECT 'Credit card', 'credit_card', 10, ${NOW}, ${NOW}
     WHERE NOT EXISTS (SELECT 1 FROM payment_methods WHERE lower(trim(name)) = 'credit card')`,
    // Cashback counts as income (product decision, 14 December 2026).
    `INSERT INTO categories (kind, name, icon, color, sort_order, created_at, updated_at)
     SELECT 'income', 'Cashback & rewards', 'gift', 'cat-5', 9, ${NOW}, ${NOW}
     WHERE NOT EXISTS (SELECT 1 FROM categories WHERE parent_id IS NULL AND kind = 'income' AND lower(trim(name)) = 'cashback & rewards')`,
  ],
};
