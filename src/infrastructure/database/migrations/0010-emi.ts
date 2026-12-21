import type { Migration } from './types';

const date = (column: string) => `date(${column}) IS ${column}`;
const money = (column: string) =>
  `typeof(${column}) = 'integer' AND ${column} BETWEEN 0 AND 9007199254740991`;

/**
 * EMI plans for purchases financed by a bank loan or a merchant (owner's request, December 2026).
 * Additive only. Card EMI stays with the card (migration 4).
 *
 * Spending is recorded as it is paid: the down payment, each confirmed instalment, extra payments,
 * charges and an early settlement are ordinary expense transactions. What is still to pay is not in
 * the ledger; it is the sum of loan_emi_events.outstanding_delta_paise, which also gives it for any past
 * date (net worth history).
 */
export const migration0010: Migration = {
  version: 10,
  name: 'emi',
  statements: [
    `CREATE TABLE loan_emi_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
      emi_type TEXT NOT NULL CHECK (emi_type IN ('bank_loan', 'merchant')),
      lender TEXT NULL CHECK (lender IS NULL OR length(trim(lender)) BETWEEN 1 AND 60),
      purchase_date TEXT NOT NULL CHECK (${date('purchase_date')}),
      price_paise INTEGER NOT NULL CHECK (${money('price_paise')} AND price_paise > 0),
      down_payment_paise INTEGER NOT NULL CHECK (${money('down_payment_paise')} AND down_payment_paise < price_paise),
      down_payment_transaction_id INTEGER NULL UNIQUE REFERENCES transactions (id) ON DELETE RESTRICT,
      category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
      source_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
      payment_method_id INTEGER NOT NULL REFERENCES payment_methods (id) ON DELETE RESTRICT,
      emi_paise INTEGER NOT NULL CHECK (${money('emi_paise')} AND emi_paise > 0),
      tenure INTEGER NOT NULL CHECK (typeof(tenure) = 'integer' AND tenure BETWEEN 1 AND 600),
      first_due_date TEXT NOT NULL CHECK (${date('first_due_date')}),
      pay_day INTEGER NOT NULL CHECK (typeof(pay_day) = 'integer' AND pay_day BETWEEN 1 AND 31),
      annual_rate_bps INTEGER NULL CHECK (annual_rate_bps IS NULL OR (typeof(annual_rate_bps) = 'integer' AND annual_rate_bps BETWEEN 0 AND 10000)),
      total_interest_paise INTEGER NULL CHECK (total_interest_paise IS NULL OR ${money('total_interest_paise')}),
      processing_fee_paise INTEGER NULL CHECK (processing_fee_paise IS NULL OR ${money('processing_fee_paise')}),
      other_charges_paise INTEGER NULL CHECK (other_charges_paise IS NULL OR ${money('other_charges_paise')}),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'closed_early')),
      closed_on TEXT NULL CHECK (closed_on IS NULL OR ${date('closed_on')}),
      notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 2000),
      reminders_on INTEGER NOT NULL DEFAULT 1 CHECK (reminders_on IN (0, 1)),
      reminders_paused INTEGER NOT NULL DEFAULT 0 CHECK (reminders_paused IN (0, 1)),
      reminder_days TEXT NOT NULL DEFAULT '1,3' CHECK (length(reminder_days) <= 40),
      reminder_time TEXT NOT NULL DEFAULT '09:00' CHECK (reminder_time GLOB '[0-2][0-9]:[0-5][0-9]'),
      overdue_daily INTEGER NOT NULL DEFAULT 1 CHECK (overdue_daily IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((status = 'closed_early') = (closed_on IS NOT NULL))
    )`,

    `CREATE TABLE loan_emi_instalments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL REFERENCES loan_emi_plans (id) ON DELETE CASCADE,
      number INTEGER NOT NULL CHECK (typeof(number) = 'integer' AND number BETWEEN 1 AND 1200),
      original_due_date TEXT NOT NULL CHECK (${date('original_due_date')}),
      due_date TEXT NOT NULL CHECK (${date('due_date')}),
      amount_paise INTEGER NOT NULL CHECK (${money('amount_paise')} AND amount_paise > 0),
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'bounced', 'replaced', 'cancelled')),
      paid_on TEXT NULL CHECK (paid_on IS NULL OR ${date('paid_on')}),
      transaction_id INTEGER NULL UNIQUE REFERENCES transactions (id) ON DELETE RESTRICT,
      reference TEXT NULL CHECK (reference IS NULL OR length(reference) <= 60),
      note TEXT NULL CHECK (note IS NULL OR length(note) <= 200),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((status = 'paid') = (transaction_id IS NOT NULL AND paid_on IS NOT NULL))
    )`,
    `CREATE INDEX idx_loan_emi_instalments_plan ON loan_emi_instalments (plan_id, due_date)`,
    // One live instalment per number; replaced and cancelled ones stay as history.
    `CREATE UNIQUE INDEX idx_loan_emi_instalments_live ON loan_emi_instalments (plan_id, number)
       WHERE status IN ('pending', 'paid', 'bounced')`,

    `CREATE TABLE loan_emi_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL REFERENCES loan_emi_plans (id) ON DELETE CASCADE,
      instalment_id INTEGER NULL REFERENCES loan_emi_instalments (id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN (
        'created', 'down_payment', 'paid', 'payment_undone', 'bounced', 'charge', 'rescheduled',
        'prepayment', 'revised', 'edited', 'closed_early'
      )),
      event_date TEXT NOT NULL CHECK (${date('event_date')}),
      amount_paise INTEGER NULL CHECK (amount_paise IS NULL OR ${money('amount_paise')}),
      transaction_id INTEGER NULL UNIQUE REFERENCES transactions (id) ON DELETE RESTRICT,
      outstanding_delta_paise INTEGER NOT NULL DEFAULT 0 CHECK (typeof(outstanding_delta_paise) = 'integer'),
      details TEXT NULL CHECK (details IS NULL OR (json_valid(details) AND length(details) <= 2000)),
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX idx_loan_emi_events_plan ON loan_emi_events (plan_id, event_date, id)`,

    `CREATE TABLE loan_emi_attachments (
      plan_id INTEGER NOT NULL REFERENCES loan_emi_plans (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      label TEXT NOT NULL CHECK (label IN ('invoice', 'agreement', 'bank_document', 'receipt', 'other')),
      note TEXT NULL CHECK (note IS NULL OR length(note) <= 200),
      created_at TEXT NOT NULL,
      PRIMARY KEY (plan_id, attachment_id)
    )`,
  ],
};
