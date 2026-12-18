import type { Migration } from './types';

/**
 * Money lent to others (owner's request, December 2026). Loans given stay investments of type
 * 'loan_given' (their ledger, events and net worth are unchanged); this adds what a lending book
 * needs around them. Additive only: new columns and tables, nothing existing changes meaning.
 *
 * - Borrower details on people: phone, address, relationship, notes, description.
 * - Borrower ID proofs (person_attachments) and witnesses per loan (loan_witnesses) with their own
 *   ID proofs (witness_attachments).
 * - Interest terms per loan: none, a fixed agreed amount, simple or compound interest, at a rate per
 *   year or per month (interest_rate_bps is the rate for that period).
 * - Labels and notes on a loan's documents (collateral, security deposit, agreement, ID proof).
 */
export const migration0009: Migration = {
  version: 9,
  name: 'lending',
  statements: [
    `ALTER TABLE people ADD COLUMN phone TEXT NULL CHECK (phone IS NULL OR length(trim(phone)) BETWEEN 1 AND 30)`,
    `ALTER TABLE people ADD COLUMN address TEXT NULL CHECK (address IS NULL OR length(trim(address)) BETWEEN 1 AND 300)`,
    `ALTER TABLE people ADD COLUMN relationship TEXT NULL CHECK (relationship IS NULL OR length(trim(relationship)) BETWEEN 1 AND 60)`,
    `ALTER TABLE people ADD COLUMN description TEXT NULL CHECK (description IS NULL OR length(trim(description)) BETWEEN 1 AND 300)`,
    `ALTER TABLE people ADD COLUMN notes TEXT NULL CHECK (notes IS NULL OR length(notes) <= 2000)`,

    `ALTER TABLE investments ADD COLUMN interest_method TEXT NULL CHECK (interest_method IS NULL OR interest_method IN ('none', 'fixed', 'simple', 'compound'))`,
    `ALTER TABLE investments ADD COLUMN interest_rate_period TEXT NULL CHECK (interest_rate_period IS NULL OR interest_rate_period IN ('year', 'month'))`,
    `ALTER TABLE investments ADD COLUMN agreed_amount INTEGER NULL CHECK (agreed_amount IS NULL OR agreed_amount >= 0)`,
    // Loans given before this version: interest at their annual rate if they had one, else none.
    `UPDATE investments
       SET interest_method = CASE WHEN COALESCE(interest_rate_bps, 0) > 0 THEN 'simple' ELSE 'none' END,
           interest_rate_period = 'year'
     WHERE type = 'loan_given'`,

    `ALTER TABLE investment_attachments ADD COLUMN label TEXT NULL CHECK (label IS NULL OR label IN ('collateral', 'security_deposit', 'agreement', 'id_proof', 'other'))`,
    `ALTER TABLE investment_attachments ADD COLUMN note TEXT NULL CHECK (note IS NULL OR length(note) <= 200)`,

    `CREATE TABLE person_attachments (
      person_id INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      note TEXT NULL CHECK (note IS NULL OR length(note) <= 200),
      created_at TEXT NOT NULL,
      PRIMARY KEY (person_id, attachment_id)
    )`,

    `CREATE TABLE loan_witnesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      investment_id INTEGER NOT NULL REFERENCES investments (id) ON DELETE CASCADE,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
      phone TEXT NULL CHECK (phone IS NULL OR length(trim(phone)) BETWEEN 1 AND 30),
      address TEXT NULL CHECK (address IS NULL OR length(trim(address)) BETWEEN 1 AND 300),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX idx_loan_witnesses_investment ON loan_witnesses (investment_id)`,

    `CREATE TABLE witness_attachments (
      witness_id INTEGER NOT NULL REFERENCES loan_witnesses (id) ON DELETE CASCADE,
      attachment_id TEXT NOT NULL UNIQUE REFERENCES attachments (id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (witness_id, attachment_id)
    )`,
  ],
};
