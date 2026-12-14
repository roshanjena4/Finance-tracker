import type { Migration } from './types';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Phase 4: the person's accounts, categories, payment methods, people, and the transaction
 * records that own journal entries (MASTER_REQUIREMENTS §6–8). Money still moves only through
 * the ledger; these tables describe it. Categories live on the transaction record (a reporting
 * label, §17), so a category can be reassigned without touching posted ledger lines.
 */
export const migration0003: Migration = {
  version: 3,
  name: 'accounts-transactions',
  statements: [
    `CREATE TABLE accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ledger_account_id INTEGER NOT NULL UNIQUE REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('bank', 'cash')),
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
      bank_name TEXT NULL CHECK (bank_name IS NULL OR length(bank_name) BETWEEN 1 AND 60),
      account_type TEXT NOT NULL CHECK (
        (kind = 'bank' AND account_type IN ('savings', 'current', 'salary', 'other')) OR
        (kind = 'cash' AND account_type = 'cash')
      ),
      identifier TEXT NULL CHECK (identifier IS NULL OR length(identifier) BETWEEN 1 AND 40),
      opening_balance_paise INTEGER NOT NULL CHECK (
        typeof(opening_balance_paise) = 'integer' AND opening_balance_paise BETWEEN -9999999999999 AND 9999999999999
      ),
      opening_date TEXT NOT NULL CHECK (date(opening_date) IS opening_date),
      opening_entry_id INTEGER NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 500),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((opening_balance_paise = 0) = (opening_entry_id IS NULL))
    )`,
    `CREATE UNIQUE INDEX ux_accounts_name ON accounts (lower(trim(name)))`,

    `CREATE TABLE categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
      icon TEXT NOT NULL CHECK (length(icon) BETWEEN 1 AND 40),
      color TEXT NOT NULL CHECK (color IN ('cat-1','cat-2','cat-3','cat-4','cat-5','cat-6','cat-7','cat-8','cat-9','cat-10')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (parent_id IS NULL OR parent_id <> id)
    )`,
    `CREATE UNIQUE INDEX ux_categories_name ON categories (COALESCE(parent_id, 0), kind, lower(trim(name)))`,
    `CREATE INDEX idx_categories_parent ON categories (parent_id, sort_order)`,
    // One level of subcategories, of the same kind as the parent.
    `CREATE TRIGGER trg_categories_parent_valid_insert
      BEFORE INSERT ON categories WHEN NEW.parent_id IS NOT NULL
      BEGIN
        SELECT RAISE(ABORT, 'categories: a subcategory needs a top-level parent of the same kind')
        WHERE NOT EXISTS (SELECT 1 FROM categories WHERE id = NEW.parent_id AND parent_id IS NULL AND kind = NEW.kind);
      END`,

    `CREATE TABLE payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
      kind TEXT NOT NULL CHECK (kind IN ('cash', 'upi', 'debit_card', 'bank_transfer', 'other')),
      default_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE SET NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX ux_payment_methods_name ON payment_methods (lower(trim(name)))`,

    `CREATE TABLE people (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
      receivable_ledger_account_id INTEGER NOT NULL UNIQUE REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX ux_people_name ON people (lower(trim(name)))`,

    `CREATE TABLE transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'refund', 'shared_expense')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
      journal_entry_id INTEGER NOT NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      transaction_date TEXT NOT NULL CHECK (date(transaction_date) IS transaction_date),
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise > 0 AND amount_paise <= 9999999999999
      ),
      account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      to_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      category_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      payment_method_id INTEGER NOT NULL REFERENCES payment_methods (id) ON DELETE RESTRICT,
      refund_of_transaction_id INTEGER NULL REFERENCES transactions (id) ON DELETE RESTRICT,
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 200),
      merchant TEXT NULL CHECK (merchant IS NULL OR length(merchant) <= 100),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((type = 'transfer') = (to_account_id IS NOT NULL)),
      CHECK (to_account_id IS NULL OR to_account_id <> account_id),
      CHECK ((type = 'transfer') = (category_id IS NULL)),
      CHECK ((type = 'refund') = (refund_of_transaction_id IS NOT NULL))
    )`,
    `CREATE INDEX idx_transactions_date ON transactions (status, transaction_date DESC, id DESC)`,
    `CREATE INDEX idx_transactions_account ON transactions (account_id, transaction_date)`,
    `CREATE INDEX idx_transactions_to_account ON transactions (to_account_id, transaction_date) WHERE to_account_id IS NOT NULL`,
    `CREATE INDEX idx_transactions_category ON transactions (category_id, transaction_date)`,
    `CREATE INDEX idx_transactions_payment_method ON transactions (payment_method_id, transaction_date)`,
    `CREATE INDEX idx_transactions_refund_of ON transactions (refund_of_transaction_id) WHERE refund_of_transaction_id IS NOT NULL`,

    `CREATE TABLE transaction_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
      person_id INTEGER NOT NULL REFERENCES people (id) ON DELETE RESTRICT,
      share_paise INTEGER NOT NULL CHECK (typeof(share_paise) = 'integer' AND share_paise > 0),
      UNIQUE (transaction_id, person_id)
    )`,
    `CREATE INDEX idx_transaction_participants_person ON transaction_participants (person_id)`,

    `CREATE TABLE transaction_attachments (
      transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (transaction_id, attachment_id)
    )`,

    // Declared after transactions exists, because it checks for transactions using a category.
    `CREATE TRIGGER trg_categories_parent_valid_update
      BEFORE UPDATE OF parent_id, kind ON categories
      BEGIN
        SELECT RAISE(ABORT, 'categories: a subcategory needs a top-level parent of the same kind')
        WHERE NEW.parent_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM categories WHERE id = NEW.parent_id AND parent_id IS NULL AND kind = NEW.kind
        );
        SELECT RAISE(ABORT, 'categories: a category with subcategories cannot become one')
        WHERE NEW.parent_id IS NOT NULL AND EXISTS (SELECT 1 FROM categories WHERE parent_id = NEW.id);
        SELECT RAISE(ABORT, 'categories: kind cannot change while subcategories or transactions use it')
        WHERE NEW.kind IS NOT OLD.kind AND (
          EXISTS (SELECT 1 FROM categories WHERE parent_id = NEW.id) OR
          EXISTS (SELECT 1 FROM transactions WHERE category_id = NEW.id)
        );
      END`,

    // Defaults (MASTER_REQUIREMENTS §8). Editable; nothing in code depends on these names.
    `INSERT INTO categories (kind, name, icon, color, sort_order, created_at, updated_at) VALUES
      ('income', 'Income', 'banknote', 'cat-4', 1, ${NOW}, ${NOW}),
      ('expense', 'Housing & Utilities', 'house', 'cat-6', 2, ${NOW}, ${NOW}),
      ('expense', 'Food & Dining', 'utensils', 'cat-1', 3, ${NOW}, ${NOW}),
      ('expense', 'Transportation', 'car', 'cat-7', 4, ${NOW}, ${NOW}),
      ('expense', 'Personal & Shopping', 'shopping-bag', 'cat-9', 5, ${NOW}, ${NOW}),
      ('expense', 'Family & Lifestyle', 'users', 'cat-2', 6, ${NOW}, ${NOW}),
      ('expense', 'Financial', 'landmark', 'cat-10', 7, ${NOW}, ${NOW}),
      ('expense', 'Investments & Assets', 'trending-up', 'cat-8', 8, ${NOW}, ${NOW})`,
    // UPI apps are payment methods, never balances (§6).
    `INSERT INTO payment_methods (name, kind, sort_order, created_at, updated_at) VALUES
      ('Cash', 'cash', 1, ${NOW}, ${NOW}),
      ('Google Pay', 'upi', 2, ${NOW}, ${NOW}),
      ('PhonePe', 'upi', 3, ${NOW}, ${NOW}),
      ('Paytm', 'upi', 4, ${NOW}, ${NOW}),
      ('BHIM', 'upi', 5, ${NOW}, ${NOW}),
      ('Other UPI', 'upi', 6, ${NOW}, ${NOW}),
      ('Debit card', 'debit_card', 7, ${NOW}, ${NOW}),
      ('Bank transfer', 'bank_transfer', 8, ${NOW}, ${NOW}),
      ('Other', 'other', 9, ${NOW}, ${NOW})`,
  ],
};
