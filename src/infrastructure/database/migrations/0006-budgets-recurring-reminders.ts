import type { Migration } from './types';

const MAX = '9999999999999';
const DATE = (column: string) => `date(${column}) IS ${column}`;

/** A budget's category must be an expense category (a top-level one or a subcategory). */
const budgetCategoryTrigger = (event: 'INSERT' | 'UPDATE OF category_id') =>
  `CREATE TRIGGER trg_budgets_category_${event === 'INSERT' ? 'insert' : 'update'}
   BEFORE ${event} ON budgets
   WHEN NEW.category_id IS NOT NULL AND
        (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT 'expense'
   BEGIN SELECT RAISE(ABORT, 'A budget needs an expense category.'); END`;

/**
 * Phase 7: budgets, recurring transactions and reminders (MASTER_REQUIREMENTS §9, §13, §5.17).
 *
 * - budgets: one row per month and scope. A NULL category is the overall monthly budget. The two
 *   partial unique indexes allow one overall budget and one budget per category in each month.
 *   Rows are only ever written by the person: a new month starts empty (§9: never copied silently).
 *   Spending is never stored; it is calculated from transactions, so it cannot drift.
 * - recurring_rules: a transaction template and its schedule. `next_index` is the first occurrence
 *   not yet generated; with the unique (rule_id, due_date) index it prevents duplicates even if the
 *   app is closed half-way through generating.
 * - pending_recurring_transactions: an occurrence waiting for review. It holds no amounts: until
 *   it is confirmed it is not a transaction and has no journal entry, so it cannot affect balances,
 *   income, expenses or budgets (§13).
 * - reminders: the person's own reminders. Card, recurring and budget notifications are derived
 *   from their own tables and need no rows here.
 */
export const migration0006: Migration = {
  version: 6,
  name: 'budgets-recurring-reminders',
  statements: [
    `CREATE TABLE budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month TEXT NOT NULL CHECK (
        length(month) = 7 AND ${DATE("month || '-01'")} AND substr(month, 5, 1) = '-'
      ),
      category_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise BETWEEN 1 AND ${MAX}
      ),
      warning_percent INTEGER NOT NULL CHECK (
        typeof(warning_percent) = 'integer' AND warning_percent BETWEEN 1 AND 100
      ),
      warned_at TEXT NULL,
      exceeded_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    'CREATE UNIQUE INDEX ux_budgets_overall ON budgets (month) WHERE category_id IS NULL',
    'CREATE UNIQUE INDEX ux_budgets_category ON budgets (month, category_id) WHERE category_id IS NOT NULL',
    'CREATE INDEX ix_budgets_category ON budgets (category_id) WHERE category_id IS NOT NULL',
    budgetCategoryTrigger('INSERT'),
    budgetCategoryTrigger('UPDATE OF category_id'),

    `CREATE TABLE recurring_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
      type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'card_payment')),
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise BETWEEN 1 AND ${MAX}
      ),
      account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      to_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      category_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      payment_method_id INTEGER NOT NULL REFERENCES payment_methods (id) ON DELETE RESTRICT,
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 200),
      merchant TEXT NULL CHECK (merchant IS NULL OR length(merchant) <= 100),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly')),
      every INTEGER NOT NULL CHECK (typeof(every) = 'integer' AND every BETWEEN 1 AND 99),
      start_date TEXT NOT NULL CHECK (${DATE('start_date')}),
      end_date TEXT NULL CHECK (end_date IS NULL OR (${DATE('end_date')} AND end_date >= start_date)),
      next_index INTEGER NOT NULL DEFAULT 0 CHECK (typeof(next_index) = 'integer' AND next_index >= 0),
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((type IN ('transfer', 'card_payment')) = (to_account_id IS NOT NULL)),
      CHECK (to_account_id IS NULL OR to_account_id <> account_id),
      CHECK ((type IN ('income', 'expense')) = (category_id IS NOT NULL))
    )`,
    'CREATE INDEX ix_recurring_rules_category ON recurring_rules (category_id) WHERE category_id IS NOT NULL',
    'CREATE INDEX ix_recurring_rules_account ON recurring_rules (account_id)',

    `CREATE TABLE pending_recurring_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_id INTEGER NOT NULL REFERENCES recurring_rules (id) ON DELETE CASCADE,
      due_date TEXT NOT NULL CHECK (${DATE('due_date')}),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'skipped')),
      transaction_id INTEGER NULL UNIQUE REFERENCES transactions (id) ON DELETE RESTRICT,
      resolved_at TEXT NULL,
      created_at TEXT NOT NULL,
      CHECK ((status = 'confirmed') = (transaction_id IS NOT NULL)),
      CHECK ((status = 'pending') = (resolved_at IS NULL)),
      UNIQUE (rule_id, due_date)
    )`,
    'CREATE INDEX ix_pending_recurring_status ON pending_recurring_transactions (status, due_date)',

    `CREATE TABLE reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 500),
      due_date TEXT NOT NULL CHECK (${DATE('due_date')}),
      repeat TEXT NOT NULL CHECK (repeat IN ('none', 'weekly', 'monthly', 'yearly')),
      days_before INTEGER NOT NULL DEFAULT 0 CHECK (typeof(days_before) = 'integer' AND days_before BETWEEN 0 AND 30),
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      completed_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (completed_at IS NULL OR repeat = 'none')
    )`,
    'CREATE INDEX ix_reminders_due ON reminders (is_enabled, due_date)',
  ],
};
