import { migration0003 } from './0003-accounts-transactions';
import type { Migration } from './types';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const MAX = '9999999999999';

const CATEGORY_UPDATE_TRIGGER = (() => {
  const found = migration0003.statements.find((s) =>
    s.includes('CREATE TRIGGER trg_categories_parent_valid_update'),
  );
  if (!found) throw new Error('Migration 3 category trigger not found.');
  return found;
})();

/**
 * Phase 6: investments, loans given, other assets, IPO applications (MASTER_REQUIREMENTS §11, §12).
 *
 * Each investment is one record with its own asset ledger account holding its cost (book value).
 * Every event that changes money (buy, sell, withdrawal, interest, dividend, charge, lending,
 * repayment) is a row in `transactions` with type 'investment', so it appears in account histories,
 * search and reports, and owns one journal entry like every other transaction. Settling what a
 * person owes from shared expenses is a 'settlement' transaction.
 *
 * Product decisions (14 December 2026): stocks and mutual funds (including paper gold and silver)
 * count at their latest entered price; physical gold and silver and other assets count at what was
 * paid, with no estimated value; the person enters the profit or loss when selling stocks or funds;
 * IPO blocked money stays in the bank balance and is only shown as blocked.
 *
 * `transactions` is rebuilt (new types and columns; account and payment method become optional for
 * events that move no account, such as interest credited into a deposit).
 */
export const migration0005: Migration = {
  version: 5,
  name: 'investments',
  rebuildsTables: true,
  statements: [
    `CREATE TABLE investments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN (
        'stock', 'mutual_fund', 'physical_metal', 'fixed_deposit', 'recurring_deposit', 'ppf', 'epf', 'loan_given', 'other_asset'
      )),
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
      institution TEXT NULL CHECK (institution IS NULL OR length(institution) BETWEEN 1 AND 100),
      symbol TEXT NULL CHECK (symbol IS NULL OR length(symbol) BETWEEN 1 AND 40),
      person_id INTEGER NULL REFERENCES people (id) ON DELETE RESTRICT,
      ledger_account_id INTEGER NOT NULL UNIQUE REFERENCES ledger_accounts (id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
      opened_on TEXT NOT NULL CHECK (date(opened_on) IS opened_on),
      closed_on TEXT NULL CHECK (closed_on IS NULL OR date(closed_on) IS closed_on),
      metal TEXT NULL CHECK (metal IS NULL OR metal IN ('gold', 'silver')),
      purity TEXT NULL CHECK (purity IS NULL OR length(purity) BETWEEN 1 AND 20),
      weight_mg INTEGER NULL CHECK (weight_mg IS NULL OR (typeof(weight_mg) = 'integer' AND weight_mg > 0)),
      rate_per_gram_paise INTEGER NULL CHECK (rate_per_gram_paise IS NULL OR rate_per_gram_paise >= 0),
      making_charges_paise INTEGER NULL CHECK (making_charges_paise IS NULL OR making_charges_paise >= 0),
      gst_paise INTEGER NULL CHECK (gst_paise IS NULL OR gst_paise >= 0),
      interest_rate_bps INTEGER NULL CHECK (interest_rate_bps IS NULL OR interest_rate_bps BETWEEN 0 AND 10000),
      maturity_date TEXT NULL CHECK (maturity_date IS NULL OR date(maturity_date) IS maturity_date),
      maturity_amount_paise INTEGER NULL CHECK (maturity_amount_paise IS NULL OR maturity_amount_paise BETWEEN 0 AND ${MAX}),
      installment_paise INTEGER NULL CHECK (installment_paise IS NULL OR installment_paise BETWEEN 1 AND ${MAX}),
      expected_repayment_date TEXT NULL CHECK (expected_repayment_date IS NULL OR date(expected_repayment_date) IS expected_repayment_date),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((type = 'physical_metal') = (metal IS NOT NULL AND purity IS NOT NULL AND weight_mg IS NOT NULL)),
      CHECK ((type = 'loan_given') = (person_id IS NOT NULL)),
      CHECK ((status = 'closed') = (closed_on IS NOT NULL))
    )`,
    'CREATE INDEX idx_investments_type ON investments (type, status)',

    `CREATE TABLE investment_valuations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      investment_id INTEGER NOT NULL REFERENCES investments (id) ON DELETE CASCADE,
      valued_on TEXT NOT NULL CHECK (date(valued_on) IS valued_on),
      price_e4 INTEGER NOT NULL CHECK (typeof(price_e4) = 'integer' AND price_e4 >= 0 AND price_e4 <= 99999999999999),
      created_at TEXT NOT NULL,
      UNIQUE (investment_id, valued_on)
    )`,

    `CREATE TABLE ipo_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company TEXT NOT NULL CHECK (length(trim(company)) BETWEEN 1 AND 100),
      ipo_name TEXT NULL CHECK (ipo_name IS NULL OR length(ipo_name) BETWEEN 1 AND 100),
      application_date TEXT NOT NULL CHECK (date(application_date) IS application_date),
      account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      applied_amount_paise INTEGER NOT NULL CHECK (typeof(applied_amount_paise) = 'integer' AND applied_amount_paise BETWEEN 1 AND ${MAX}),
      mandate_reference TEXT NULL CHECK (mandate_reference IS NULL OR length(mandate_reference) <= 100),
      status TEXT NOT NULL CHECK (status IN (
        'applied', 'amount_blocked', 'allotted', 'partially_allotted', 'not_allotted', 'refund_pending', 'refund_received', 'listed_holding'
      )),
      allotted_units INTEGER NULL CHECK (allotted_units IS NULL OR allotted_units > 0),
      allotment_price_paise INTEGER NULL CHECK (allotment_price_paise IS NULL OR allotment_price_paise > 0),
      allotment_date TEXT NULL CHECK (allotment_date IS NULL OR date(allotment_date) IS allotment_date),
      listing_price_paise INTEGER NULL CHECK (listing_price_paise IS NULL OR listing_price_paise > 0),
      investment_id INTEGER NULL UNIQUE REFERENCES investments (id) ON DELETE SET NULL,
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((allotted_units IS NULL) = (allotment_price_paise IS NULL))
    )`,

    `CREATE TABLE investment_attachments (
      investment_id INTEGER NOT NULL REFERENCES investments (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (investment_id, attachment_id)
    )`,
    `CREATE TABLE ipo_attachments (
      ipo_id INTEGER NOT NULL REFERENCES ipo_applications (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (ipo_id, attachment_id)
    )`,

    // transactions: + investment and settlement.
    'DROP TRIGGER trg_categories_parent_valid_update',
    `CREATE TABLE transactions_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN (
        'income', 'expense', 'transfer', 'refund', 'shared_expense', 'card_payment', 'card_charge', 'cashback',
        'investment', 'settlement'
      )),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
      journal_entry_id INTEGER NOT NULL UNIQUE REFERENCES journal_entries (id) ON DELETE RESTRICT,
      transaction_date TEXT NOT NULL CHECK (date(transaction_date) IS transaction_date),
      amount_paise INTEGER NOT NULL CHECK (
        typeof(amount_paise) = 'integer' AND amount_paise > 0 AND amount_paise <= ${MAX}
      ),
      account_id INTEGER NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      to_account_id INTEGER NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      category_id INTEGER NULL REFERENCES categories (id) ON DELETE RESTRICT,
      payment_method_id INTEGER NULL REFERENCES payment_methods (id) ON DELETE RESTRICT,
      refund_of_transaction_id INTEGER NULL REFERENCES transactions (id) ON DELETE RESTRICT,
      charge_kind TEXT NULL CHECK (charge_kind IS NULL OR charge_kind IN ('annual_fee', 'interest', 'late_fee', 'gst', 'emi_interest', 'other')),
      investment_id INTEGER NULL REFERENCES investments (id) ON DELETE RESTRICT,
      investment_action TEXT NULL CHECK (investment_action IS NULL OR investment_action IN (
        'buy', 'opening', 'salary_contribution', 'sell', 'withdraw', 'interest_paid', 'interest_credited', 'dividend', 'charge'
      )),
      units_milli INTEGER NULL CHECK (units_milli IS NULL OR (typeof(units_milli) = 'integer' AND units_milli > 0)),
      realized_gain_paise INTEGER NULL CHECK (
        realized_gain_paise IS NULL OR (typeof(realized_gain_paise) = 'integer' AND realized_gain_paise BETWEEN -${MAX} AND ${MAX})
      ),
      person_id INTEGER NULL REFERENCES people (id) ON DELETE RESTRICT,
      description TEXT NULL CHECK (description IS NULL OR length(description) <= 200),
      merchant TEXT NULL CHECK (merchant IS NULL OR length(merchant) <= 100),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((type IN ('transfer', 'card_payment')) = (to_account_id IS NOT NULL)),
      CHECK (to_account_id IS NULL OR to_account_id <> account_id),
      CHECK ((type = 'refund') = (refund_of_transaction_id IS NOT NULL)),
      CHECK ((type = 'card_charge') = (charge_kind IS NOT NULL)),
      CHECK ((type = 'investment') = (investment_id IS NOT NULL AND investment_action IS NOT NULL)),
      CHECK ((type = 'settlement') = (person_id IS NOT NULL)),
      -- Only investment events that move no account (opening, from salary, interest credited) lack one.
      CHECK ((account_id IS NULL) = (type = 'investment' AND investment_action IN ('opening', 'salary_contribution', 'interest_credited'))),
      CHECK ((account_id IS NULL) = (payment_method_id IS NULL)),
      -- A category labels income and spending; movements of money have none.
      CHECK ((category_id IS NULL) = (
        type IN ('transfer', 'card_payment', 'settlement') OR
        (type = 'investment' AND investment_action IN ('buy', 'opening', 'sell', 'withdraw'))
      ))
    )`,
    `INSERT INTO transactions_new (id, type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
       category_id, payment_method_id, refund_of_transaction_id, charge_kind, description, merchant, notes, created_at, updated_at)
     SELECT id, type, status, journal_entry_id, transaction_date, amount_paise, account_id, to_account_id,
       category_id, payment_method_id, refund_of_transaction_id, charge_kind, description, merchant, notes, created_at, updated_at
     FROM transactions`,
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
    CATEGORY_UPDATE_TRIGGER,

    // Interest and dividends are income; realised gains and losses are kept apart from income totals.
    `INSERT INTO ledger_accounts (code, name, type, subtype, is_system, created_at, updated_at) VALUES
      ('income:investment', 'Investment income', 'income', 'income', 1, ${NOW}, ${NOW}),
      ('income:investment-gains', 'Investment gains and losses', 'income', 'income', 1, ${NOW}, ${NOW})`,
  ],
};
