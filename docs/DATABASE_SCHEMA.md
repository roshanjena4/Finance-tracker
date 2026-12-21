# DATABASE SCHEMA

## 1. Purpose

This document defines the database architecture, schema, relationships, constraints and data integrity requirements for the Personal Finance Manager application.

The authoritative application requirements are maintained in:
`docs/MASTER_REQUIREMENTS.md`

Do not duplicate business requirements from the master document.

## 2. Database Principles

- Follow the database technology and architecture defined in MASTER_REQUIREMENTS.md.
- Maintain offline-first data storage.
- Enforce database encryption as specified in the master requirements.
- Use appropriate primary keys and foreign keys.
- Enforce data integrity through database constraints.
- Use appropriate indexes for frequently queried data.
- Avoid unnecessary duplication of data.
- Store monetary values using accurate numeric representations. Never use floating-point arithmetic for financial calculations.
- Store dates and timestamps consistently.
- Support reliable database transactions and rollback.
- Never store sensitive information in plaintext when encryption is required.

## 3. Schema Documentation

For every database table, document:

- Table name
- Purpose
- Column name
- Data type
- Primary key
- Foreign key
- Nullable / NOT NULL
- Default value
- Unique constraints
- Check constraints
- Indexes
- Relationships

## 4. Relationship Documentation

Document relationships between tables, including:

- One-to-one
- One-to-many
- Many-to-many

Clearly identify foreign keys and deletion/update behavior.

## 5. Database Migration Strategy

- Maintain version-controlled database migrations.
- Never modify an already released migration in a way that breaks existing user databases.
- Support sequential schema upgrades.
- Preserve existing user data during upgrades.
- Provide rollback or recovery strategies where feasible.
- Test migrations against existing database versions.

## 6. Data Integrity and Financial Accuracy

- Prevent invalid financial amounts.
- Prevent duplicate transaction records where business rules require uniqueness.
- Ensure related records remain consistent.
- Handle deleted, archived and modified records according to master requirements.
- Preserve historical financial records where required.

## 7. Implementation Status

Maintain a clear status for every table and relationship:

- Planned
- Designed
- Implemented
- Tested

Update this document whenever the database schema changes.

## 8. Source of Truth

If any conflict occurs:
1. MASTER_REQUIREMENTS.md defines the intended business requirements.
2. This document defines the approved database structure.
3. Actual implementation must satisfy both.

Never introduce an undocumented schema change without reviewing its impact.

---

# Approved schema

Engine: SQLite with SQLCipher 4 (AES-256) on Android, through `@capacitor-community/sqlite` 8.1.1. Opened only in the plugin's `secret` mode with the app-generated key (see [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md)). `PRAGMA foreign_keys = ON` on every connection.

Conventions:
- **Timestamps:** ISO-8601 UTC text (`2026-12-14T06:30:00.000Z`), unless stated otherwise.
- **Lockout instants:** epoch milliseconds as INTEGER.
- **Money:** INTEGER paise. No table in this migration stores money.
- **Booleans:** INTEGER 0/1 with a CHECK.
- **Single-row tables:** enforced with `id INTEGER PRIMARY KEY CHECK (id = 1)`.

Source: `src/infrastructure/database/migrations/`. Runner: `src/infrastructure/database/migrator.ts`.

## Migration log

| Version | Name | Phase | Status |
| --- | --- | --- | --- |
| 1 | security-foundation | 2 | Implemented, tested (sql.js); on-device SQLCipher not yet verified |
| 2 | ledger | 3 | Implemented, tested (sql.js) |
| 3 | accounts-transactions | 4 | Implemented, tested (sql.js) |
| 4 | credit-cards | 5 | Implemented, tested (sql.js), including an upgrade from version 3 with data |
| 5 | investments | 6 | Implemented, tested (sql.js); rebuilds `transactions` with the same safe procedure as migration 4 |
| 6 | budgets-recurring-reminders | 7 | Implemented, tested (sql.js); new tables only, no rebuild |
| 7 | backup-history | 9 | Implemented, tested (sql.js) |
| 8 | loans | 10 | Implemented, tested (sql.js); rebuilds `transactions` with the same safe procedure as migrations 4 and 5 |

Migration rules, as implemented:
- **Table rebuilds** (SQLite cannot change constraints in place) set `rebuildsTables: true`. The migrator then follows SQLite's documented procedure: `PRAGMA foreign_keys = OFF` outside the transaction, then create the new table, copy, drop, rename, and recreate the indexes. `PRAGMA foreign_key_check` must return nothing before commit, and foreign keys are switched back on afterwards, even on failure. Triggers that refer to a rebuilt table are dropped and recreated from their original text.
- Every migration runs in a transaction together with its `schema_migrations` row, so a failed upgrade leaves the previous version intact (tested).
- A SHA-256 checksum of each applied migration is stored. If an applied migration has changed, the app refuses to open the data (tested).
- If the database holds a version newer than the app knows, the app refuses to open it rather than risk damage (tested).

## schema_migrations

Created by the runner before any migration. Status: **Implemented, tested.**

| Column | Type | PK | FK | Null | Default | Constraints |
| --- | --- | --- | --- | --- | --- | --- |
| version | INTEGER | yes | | NOT NULL | | CHECK ≥ 1 |
| name | TEXT | | | NOT NULL | | |
| checksum | TEXT | | | NOT NULL | | CHECK length = 64 (hex SHA-256) |
| applied_at | TEXT | | | NOT NULL | | |

## app_settings

Key-value settings stored inside the encrypted database. `WITHOUT ROWID`. Status: **Implemented, tested.**

| Column | Type | PK | Null | Constraints |
| --- | --- | --- | --- | --- |
| key | TEXT | yes | NOT NULL | length 1–100 |
| value | TEXT | | NOT NULL | length ≤ 10,000 |
| updated_at | TEXT | | NOT NULL | |

## security_settings

The single row holding the PIN verifier, lockout state and data keys. Status: **Implemented, tested.**

| Column | Type | Null | Default | Constraints / notes |
| --- | --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | | CHECK id = 1 |
| pin_hash | TEXT | NOT NULL | | base64 PBKDF2-SHA256 output (32 bytes); never the PIN |
| pin_salt | TEXT | NOT NULL | | base64, 16 random bytes |
| pin_kdf | TEXT | NOT NULL | | CHECK IN ('PBKDF2-SHA256') |
| pin_kdf_iterations | INTEGER | NOT NULL | | CHECK ≥ 1; 600,000 in production |
| failed_attempts | INTEGER | NOT NULL | 0 | CHECK ≥ 0 |
| locked_until | INTEGER | NULL | | epoch ms; CHECK ≥ 0 |
| last_failure_at | INTEGER | NULL | | epoch ms; CHECK ≥ 0 |
| attachment_key | TEXT | NOT NULL | | base64 AES-256 key for attachment files |
| database_key | TEXT | NOT NULL | | hex SQLCipher passphrase (64 chars); kept so a new recovery key can be issued |
| pin_changed_at | TEXT | NOT NULL | | |
| created_at | TEXT | NOT NULL | | |
| updated_at | TEXT | NOT NULL | | |

## recovery_configuration

The single row recording the recovery key's status. The key itself is never stored. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | CHECK id = 1 |
| escrow_version | INTEGER | NOT NULL | CHECK ≥ 1; format of the key escrow file |
| created_at | TEXT | NOT NULL | |
| confirmed_at | TEXT | NULL | NULL until the person confirms they saved the key; setup is incomplete while NULL |

## attachments

Metadata for encrypted bill and receipt files. The bytes live in the app's private storage, as `secure/<random-uuid>.bin`. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | TEXT PK | NOT NULL | UUID, CHECK length = 36; also bound into the encryption (AAD) |
| storage_name | TEXT | NOT NULL | UNIQUE; random, unrelated to id |
| mime_type | TEXT | NOT NULL | length 1–100; the service accepts image/jpeg, image/png, image/webp, application/pdf |
| byte_size | INTEGER | NOT NULL | CHECK ≥ 0; the service caps it at 15 MB |
| sha256 | TEXT | NOT NULL | hex SHA-256 of the plaintext, checked on read; CHECK length = 64 |
| created_at | TEXT | NOT NULL | |

Relationships: none yet. Owners (`transaction_attachments` and asset or gold bill links) arrive with Phases 4 and 6. Each will be a link table with `ON DELETE` rules decided then; an attachment is deleted only through `AttachmentService`, which removes the file too.

## audit_logs

Append-only security and data events. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| occurred_at | TEXT | NOT NULL | |
| event_type | TEXT | NOT NULL | length 1–64, e.g. `security.pin_changed` |
| entity_type | TEXT | NULL | length 1–64 |
| entity_id | TEXT | NULL | length 1–64 |
| details | TEXT | NULL | CHECK json_valid; never PINs, keys or amounts |

Indexes: `idx_audit_logs_occurred_at (occurred_at)`, `idx_audit_logs_event_type (event_type, occurred_at)`.

Phase 3 will extend auditing to financial changes (create, edit, reverse) under the accounting design.

## ledger_accounts

The chart of accounts. Every place money can be is one row. Conventions are in [ACCOUNTING_CONVENTIONS.md](ACCOUNTING_CONVENTIONS.md). Status: **Implemented, tested.**

| Column | Type | Null | Default | Constraints / notes |
| --- | --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | | |
| code | TEXT | NOT NULL | | UNIQUE, length 1–64; a stable key, e.g. `income:general` |
| name | TEXT | NOT NULL | | length 1–100 |
| type | TEXT | NOT NULL | | asset, liability, equity, income, expense |
| subtype | TEXT | NOT NULL | | must fit the type (CHECK): asset → bank, cash, receivable, investment, other_asset; liability → credit_card, payable, other_liability; equity → opening_balance; income → income; expense → expense |
| is_system | INTEGER | NOT NULL | 0 | 0/1 |
| is_active | INTEGER | NOT NULL | 1 | 0/1; inactive accounts take no new entries but can be reversed |
| created_at, updated_at | TEXT | NOT NULL | | |

Seeded system accounts: `equity:opening-balances`, `income:general`, `expense:general`.
Trigger `trg_ledger_accounts_type_fixed`: type and subtype cannot change once the account has lines.

## journal_entries

Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| entry_date | TEXT | NOT NULL | YYYY-MM-DD; CHECK it is a real date |
| kind | TEXT | NOT NULL | opening_balance, income, expense, transfer, card_purchase, card_payment, refund, lending, loan_repayment_received, borrowing, loan_repayment_made, shared_expense, adjustment, reversal |
| status | TEXT | NOT NULL | draft or posted (default draft) |
| description | TEXT | NULL | ≤ 500 |
| reverses_entry_id | INTEGER | NULL | FK → journal_entries.id ON DELETE RESTRICT; UNIQUE; set if and only if kind = reversal |
| replaces_entry_id | INTEGER | NULL | FK → journal_entries.id ON DELETE RESTRICT; UNIQUE; the entry this one corrects |
| related_entry_id | INTEGER | NULL | FK → journal_entries.id ON DELETE RESTRICT; e.g. a refund's original expense |
| created_at | TEXT | NOT NULL | |
| posted_at | TEXT | NULL | NOT NULL exactly when status = posted (CHECK) |

Indexes: `idx_journal_entries_date (status, entry_date, id)`, `idx_journal_entries_related (related_entry_id)` (partial).

Triggers:
- `trg_journal_entries_insert_as_draft`: an entry must be inserted as a draft.
- `trg_journal_entries_reversal_target`: a reversal may only target a posted entry that is not itself a reversal.
- `trg_journal_entries_post_balanced`: posting requires at least two lines summing to zero.
- `trg_journal_entries_posted_immutable` and `trg_journal_entries_posted_undeletable`: a posted entry can't be updated or deleted.

## journal_lines

Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| entry_id | INTEGER | NOT NULL | FK → journal_entries.id ON DELETE CASCADE (only drafts can be deleted) |
| line_no | INTEGER | NOT NULL | ≥ 1; UNIQUE (entry_id, line_no) |
| ledger_account_id | INTEGER | NOT NULL | FK → ledger_accounts.id ON DELETE RESTRICT |
| amount_paise | INTEGER | NOT NULL | signed (debit +, credit −); integer type, non-zero, within ±9,999,999,999,999 |
| memo | TEXT | NULL | ≤ 200 |

Index: `idx_journal_lines_account (ledger_account_id, entry_id)`.
Triggers:
- `trg_journal_lines_insert_draft_only`: lines can only be added to a draft entry.
- `trg_journal_lines_posted_immutable` and `trg_journal_lines_posted_undeletable`: lines of a posted entry can't be updated or deleted.

Relationships:
- ledger_accounts 1 — n journal_lines (RESTRICT: an account with lines cannot be deleted).
- journal_entries 1 — n journal_lines.
- journal_entries 1 — 0..1 reversal (via reverses_entry_id).
- journal_entries 1 — 0..1 replacement (via replaces_entry_id).

## accounts

The person's bank and cash accounts. Each owns one asset ledger account. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| ledger_account_id | INTEGER | NOT NULL | UNIQUE; FK → ledger_accounts ON DELETE RESTRICT |
| kind | TEXT | NOT NULL | bank or cash |
| name | TEXT | NOT NULL | 1–60 characters; unique case-insensitively (`ux_accounts_name`) |
| bank_name | TEXT | NULL | 1–60 characters; required for bank accounts (service) |
| account_type | TEXT | NOT NULL | bank: savings, current, salary, other; cash: cash (CHECK) |
| identifier | TEXT | NULL | account number or reference, ≤ 40; shown masked |
| opening_balance_paise | INTEGER | NOT NULL | signed integer paise |
| opening_date | TEXT | NOT NULL | YYYY-MM-DD |
| opening_entry_id | INTEGER | NULL | UNIQUE; FK → journal_entries; NULL exactly when the opening balance is 0 (CHECK) |
| notes | TEXT | NULL | ≤ 500 |
| is_active | INTEGER | NOT NULL | 1 active, 0 archived (archived accounts take no new transactions) |
| sort_order, created_at, updated_at | | NOT NULL | |

The balance is never stored: it comes from the ledger.

## categories

Status: **Implemented, tested.** Seeded with the eight defaults from MASTER_REQUIREMENTS §8; nothing in code depends on their names.

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| parent_id | INTEGER | NULL | FK → categories ON DELETE RESTRICT; one level only, same kind (triggers) |
| kind | TEXT | NOT NULL | income or expense |
| name | TEXT | NOT NULL | 1–40; unique per parent and kind, case-insensitive (`ux_categories_name`) |
| icon | TEXT | NOT NULL | a name from the curated Lucide set (validated by the service) |
| color | TEXT | NOT NULL | cat-1 … cat-10 (CHECK) |
| sort_order | INTEGER | NOT NULL | |
| is_enabled | INTEGER | NOT NULL | turning a category off hides it from new transactions only |
| created_at, updated_at | TEXT | NOT NULL | |

Triggers:
- `trg_categories_parent_valid_insert` and `trg_categories_parent_valid_update`: a subcategory's parent must be a top-level category of the same kind.
- A category that has subcategories cannot itself become a subcategory.
- A category's kind cannot change while subcategories or transactions use it.

Deleting a category that has transactions is refused unless they are reassigned first. Reassigning changes only `transactions.category_id`, never the ledger.

## payment_methods

Status: **Implemented, tested.** Seeded with Cash, Google Pay, PhonePe, Paytm, BHIM, Other UPI, Debit card, Bank transfer and Other.

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| name | TEXT | NOT NULL | 1–40; unique case-insensitively |
| kind | TEXT | NOT NULL | cash, upi, debit_card, bank_transfer, other |
| default_account_id | INTEGER | NULL | FK → accounts ON DELETE SET NULL; the linked bank account for a UPI app |
| is_enabled, sort_order, created_at, updated_at | | NOT NULL | |

A payment method never has a balance. Which methods fit which accounts: cash with cash accounts; UPI, debit card and bank transfer with bank accounts; Other with either. This is enforced by the service.

## people

People who share expenses. Each has a receivable ledger account. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| name | TEXT | NOT NULL | 1–60; unique case-insensitively |
| receivable_ledger_account_id | INTEGER | NOT NULL | UNIQUE; FK → ledger_accounts |
| created_at, updated_at | TEXT | NOT NULL | |

## transactions

The record a person sees. It owns exactly one current journal entry. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | NOT NULL | |
| type | TEXT | NOT NULL | income, expense, transfer, refund, shared_expense |
| status | TEXT | NOT NULL | active or deleted |
| journal_entry_id | INTEGER | NOT NULL | UNIQUE; FK → journal_entries. On edit, it points to the corrected entry |
| transaction_date | TEXT | NOT NULL | YYYY-MM-DD |
| amount_paise | INTEGER | NOT NULL | > 0 (the full bill for a shared expense) |
| account_id | INTEGER | NOT NULL | FK → accounts; the from, into or paid-from account |
| to_account_id | INTEGER | NULL | FK → accounts; set if and only if the type is transfer; differs from account_id |
| category_id | INTEGER | NULL | FK → categories ON DELETE RESTRICT; NULL if and only if the type is transfer. Refunds take the original's category |
| payment_method_id | INTEGER | NOT NULL | FK → payment_methods |
| refund_of_transaction_id | INTEGER | NULL | FK → transactions; set if and only if the type is refund |
| description, merchant, notes | TEXT | NULL | ≤ 200 / 100 / 1000 |
| created_at, updated_at | TEXT | NOT NULL | |

Indexes:
- `(status, transaction_date DESC, id DESC)` for the list;
- account, to_account (partial), category, payment method;
- refund_of (partial).

## transaction_participants

Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | |
| transaction_id | INTEGER | NOT NULL | FK → transactions ON DELETE CASCADE |
| person_id | INTEGER | NOT NULL | FK → people ON DELETE RESTRICT; UNIQUE (transaction_id, person_id) |
| share_paise | INTEGER | NOT NULL | > 0; what the person owes |

## transaction_attachments

Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| transaction_id | INTEGER | NOT NULL | FK → transactions ON DELETE CASCADE |
| attachment_id | TEXT | NOT NULL | UNIQUE; FK → attachments ON DELETE RESTRICT |
| created_at | TEXT | NOT NULL | PK (transaction_id, attachment_id) |

Relationships added in Phase 4:
- accounts 1–1 ledger_accounts
- people 1–1 ledger_accounts (receivable)
- categories 1–n categories (one level)
- transactions n–1 accounts, categories, payment_methods
- transactions 1–1 journal_entries (current)
- transactions 1–n transaction_participants n–1 people
- transactions 1–n transaction_attachments 1–1 attachments
- refunds n–1 transactions

## Phase 5 changes (migration 4)

The following tables were rebuilt:

- **accounts**
  - `kind` and `account_type` also allow `credit_card`.
  - New columns:

    | Column | Type | Constraints / notes |
    | --- | --- | --- |
    | credit_limit_paise | INTEGER NULL | 1 to ₹99,99,99,99,999.99 |
    | statement_day | INTEGER NULL | 1–31; months shorter than the day use their last day |
    | due_day | INTEGER NULL | 1–31 |
    | payment_source_account_id | INTEGER NULL | FK → accounts ON DELETE SET NULL; never itself |

  - CHECK: the three card fields are set if and only if the kind is `credit_card`; a payment source only on cards.
  - A card's `opening_balance_paise` is the amount **owed** (as people read it). Its ledger account is a liability (`credit_card`).
- **payment_methods**
  - `kind` also allows `credit_card`.
  - Seeded "Credit card".
- **transactions**
  - `type` also allows `card_payment` (bank or cash → card; `to_account_id` is the card; no category), `card_charge` and `cashback`.
  - New `charge_kind` (annual_fee, interest, late_fee, gst, emi_interest, other): set if and only if the type is `card_charge`.

Seeded category: "Cashback & rewards" (income). Cashback counts as income (product decision, 14 December 2026).

## card_statements

One row per closed billing cycle. **Totals are not stored.** They are calculated from the ledger every time, so they can't drift from it. Status: **Implemented, tested.**

| Column | Type | Null | Constraints / notes |
| --- | --- | --- | --- |
| id | INTEGER PK | NOT NULL | |
| card_account_id | INTEGER | NOT NULL | FK → accounts ON DELETE RESTRICT |
| period_start, period_end | TEXT | NOT NULL | YYYY-MM-DD; start ≤ end; UNIQUE (card, period_end) |
| due_date | TEXT | NOT NULL | after period_end (CHECK) |
| minimum_due_paise | INTEGER | NULL | the bank's figure, entered at review; NULL means the app shows an estimate |
| reviewed_at | TEXT | NULL | set when the person confirms the statement |
| created_at | TEXT | NOT NULL | |

## emi_plans and emi_installments

Status: **Implemented, tested.**

emi_plans:

| Column | Type | Constraints / notes |
| --- | --- | --- |
| card_account_id | INTEGER | FK → accounts |
| description | TEXT | 1–100 |
| principal_paise | INTEGER | > 0 |
| months | INTEGER | 1–120 |
| annual_rate_bps | INTEGER | 0–10000 (0 = no-cost EMI) |
| gst_rate_bps | INTEGER | 0–5000 |
| first_statement_date | TEXT | date |
| purchase_transaction_id | INTEGER NULL | FK → transactions ON DELETE SET NULL |

emi_installments:

| Column | Type | Constraints / notes |
| --- | --- | --- |
| plan_id | INTEGER | FK → emi_plans ON DELETE CASCADE |
| number | INTEGER | UNIQUE (plan_id, number) |
| statement_date | TEXT | indexed |
| principal_paise, interest_paise, gst_paise | INTEGER | ≥ 0 |
| charge_transaction_id | INTEGER NULL | UNIQUE; FK → transactions; the card charge that recorded this instalment's interest and GST |

## card_reward_entries

| Column | Type | Constraints / notes |
| --- | --- | --- |
| card_account_id | INTEGER | FK → accounts |
| entry_date | TEXT | date |
| points | INTEGER | non-zero; negative when points are used |
| note | TEXT NULL | ≤ 200 |
| created_at | TEXT | |

Points are a count, not money. Redeeming points as cashback is recorded as a cashback transaction.

## Phase 6 changes (migration 5)

Investments, loans given and other assets each own one ledger account. What they are worth on the books is that account's balance; nothing is stored twice.

### investments

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| type | TEXT | stock, mutual_fund, physical_metal, fixed_deposit, recurring_deposit, ppf, epf, loan_given, other_asset |
| name | TEXT | 1–100 characters |
| institution | TEXT NULL | broker, bank, jeweller or fund house; ≤ 100 |
| symbol | TEXT NULL | ≤ 40 |
| person_id | INTEGER NULL | FK → people; set if and only if `loan_given` |
| ledger_account_id | INTEGER | FK → ledger_accounts, UNIQUE. Subtype `receivable` for loans given, `other_asset` for metal and other assets, `investment` otherwise |
| status | TEXT | active, closed; `closed_on` set if and only if closed |
| opened_on, closed_on | TEXT | calendar dates |
| metal, purity, weight_mg | TEXT, TEXT, INTEGER | physical metal only (gold or silver), all three set if and only if `physical_metal`; weight in milligrams |
| rate_per_gram_paise, making_charges_paise, gst_paise | INTEGER NULL | physical metal purchase details, ≥ 0 |
| interest_rate_bps | INTEGER NULL | 0–10000 (basis points) |
| maturity_date, maturity_amount_paise | TEXT NULL, INTEGER NULL | deposits |
| installment_paise | INTEGER NULL | recurring deposits |
| expected_repayment_date | TEXT NULL | loans given |
| notes | TEXT NULL | ≤ 1000 |
| created_at, updated_at | TEXT | UTC |

### investment_valuations

Prices entered for stocks and mutual funds only (`investment_id`, `valued_on`, `price_e4` = price in ten-thousandths of a rupee, `created_at`). One price per holding per day (UNIQUE); a second entry that day replaces the first.

### ipo_applications

`company`, `ipo_name`, `application_date`, `account_id` (the bank account the amount is blocked in), `applied_amount_paise`, `mandate_reference`, `status` (applied, amount_blocked, allotted, partially_allotted, not_allotted, refund_pending, refund_received, listed_holding), `allotted_units`, `allotment_price_paise`, `allotment_date`, `listing_price_paise`, `investment_id` (the holding created at allotment, UNIQUE), `notes`, timestamps. **Nothing is posted for an application**: blocked money stays in the bank balance and is only shown as blocked (product decision, 14 December 2026).

### investment_attachments and ipo_attachments

Link tables to encrypted `attachments`, like `transaction_attachments` (bills for jewellery, statements, contract notes).

### transactions (rebuilt)

- `type` also allows `investment` and `settlement` (a person paying back their share of a split expense).
- New columns: `investment_id`, `investment_action` (buy, opening, salary_contribution, sell, withdraw, interest_paid, interest_credited, dividend, charge), `units_milli` (thousandths of a unit, > 0), `realized_gain_paise`, `person_id`.
- `account_id` and `payment_method_id` are now nullable. CHECK: no account if and only if the action is `opening`, `salary_contribution` or `interest_credited` (money that never passed through your bank or cash); no payment method if and only if no account.
- CHECK: no category if and only if the type is transfer, card_payment or settlement, or the investment action is buy, opening, sell or withdraw.

Seeded ledger accounts: `income:investment` (interest and dividends) and `income:investment-gains` (realised gains and losses).

## Phase 7 changes (migration 6)

MASTER_REQUIREMENTS §17 lists budgets, budget_categories, recurring_rules, pending_recurring_transactions, reminders and monthly_snapshots. Phase 7 implements the first five as four tables: an overall budget and a category budget differ only in whether a category is set, so one `budgets` table holds both. `monthly_snapshots` belongs to reporting (Phase 8).

### budgets

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| month | TEXT | `YYYY-MM`, a real month (CHECK) |
| category_id | INTEGER NULL | FK → categories ON DELETE RESTRICT. NULL = the overall monthly budget. Must be an expense category, top-level or subcategory (triggers on insert and update) |
| amount_paise | INTEGER | 1 to 9,999,999,999,999 |
| warning_percent | INTEGER | 1–100 |
| warned_at, exceeded_at | TEXT NULL | when the warning and the overspend were last notified; cleared when the amount or warning level changes |
| created_at, updated_at | TEXT | UTC |

Indexes: `ux_budgets_overall` (one overall budget a month, partial on `category_id IS NULL`), `ux_budgets_category` (one budget per category a month), `ix_budgets_category`.

Rules:
- Rows are written only when the person saves a month. A new month has none: nothing is copied silently (§9). "Start from November" fills the form; the person saves it.
- Spending is never stored. It is calculated from `transactions` for the month (see ACCOUNTING_CONVENTIONS §4d), so it cannot drift. Past months keep their rows: that is the budget history.
- Deleting a category removes its budget rows (the delete dialog says so). Its transactions and recurring rules move to the chosen category.

### recurring_rules

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| name | TEXT | 1–60 |
| type | TEXT | income, expense, transfer, card_payment |
| amount_paise | INTEGER | > 0 |
| account_id | INTEGER | FK → accounts |
| to_account_id | INTEGER NULL | FK → accounts; set if and only if transfer or card_payment; differs from account_id |
| category_id | INTEGER NULL | FK → categories; set if and only if income or expense |
| payment_method_id | INTEGER | FK → payment_methods |
| description, merchant, notes | TEXT NULL | ≤ 200 / 100 / 1000 |
| frequency, every | TEXT, INTEGER | daily, weekly, monthly or yearly; every 1–99 |
| start_date, end_date | TEXT, TEXT NULL | end ≥ start |
| next_index | INTEGER | ≥ 0; the first occurrence not yet created |
| is_enabled | INTEGER | 0/1 |
| created_at, updated_at | TEXT | UTC |

Occurrence *n* is `start_date + n × every units`, counted from the start each time, so a rule on the 31st falls on 28 February and on 31 March again.

### pending_recurring_transactions

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| rule_id | INTEGER | FK → recurring_rules ON DELETE CASCADE |
| due_date | TEXT | date; UNIQUE (rule_id, due_date) |
| status | TEXT | pending, confirmed, skipped |
| transaction_id | INTEGER NULL | UNIQUE FK → transactions; set if and only if confirmed |
| resolved_at | TEXT NULL | NULL if and only if pending |
| created_at | TEXT | UTC |

A pending row holds no amounts and has no journal entry: it is not a transaction, so it cannot affect balances, income, expenses or budgets (§13). The rule's template is read when the entry is reviewed. Confirming creates the transaction and marks the row in one database transaction. Duplicate generation is impossible: the cursor (`next_index`) and the unique (rule_id, due_date) index both guard it, so a crash half-way through is harmless (tested).

### reminders

`title` (1–80), `notes` (≤ 500), `due_date`, `repeat` (none, weekly, monthly, yearly), `days_before` (0–30), `is_enabled`, `completed_at` (one-off reminders only), timestamps. Card-due, recurring and budget notifications are derived from their own tables and need no rows here.

### app_settings key

`notifications`: JSON with `enabled`, `cardDue`, `cardDaysBefore` (0–30), `recurring`, `budgets`, `reminders`. Read defensively: anything missing or invalid falls back to the defaults (all kinds on, notifications off until the person allows them).

## Phase 9 changes (migration 7)

### backup_history

One row per backup made, restore attempted, safety copy kept or restore undone on this phone. It belongs to the phone: never backed up, never replaced by a restore.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| kind | TEXT | backup, restore, safety_copy, undo_restore |
| status | TEXT | completed, failed |
| file_name | TEXT NULL | ≤ 120 |
| backup_created_at | TEXT NULL | when the backup itself was made |
| schema_version | INTEGER NULL | |
| size_bytes, transaction_count, attachment_count | INTEGER NULL | ≥ 0 |
| detail | TEXT NULL | ≤ 200; a failure reason only, never figures or names |
| created_at | TEXT | UTC |

Backups and restores are described in SECURITY_ARCHITECTURE §5. In short: data tables are copied out whole; a restore replaces them in one transaction and verifies the ledger before committing. `monthly_snapshots` is not built: reports recalculate from the ledger (ACCOUNTING_CONVENTIONS §4e).

## Phase 10 changes (migration 8)

Money borrowed (MASTER_REQUIREMENTS §7 "Borrowing", §16 "Loans payable"), found missing in the Phase 10 requirements review.

### loans

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| lender | TEXT | 1–100; a bank or a person |
| description | TEXT NULL | ≤ 200 |
| ledger_account_id | INTEGER | UNIQUE FK → ledger_accounts; a liability, subtype `payable`, whose balance is what is still owed |
| borrowed_on | TEXT | date; no event of the loan may be dated earlier |
| interest_rate_bps | INTEGER NULL | 0–10000 |
| due_date | TEXT NULL | date |
| notes | TEXT NULL | ≤ 1000 |
| status, closed_on | TEXT, TEXT NULL | active or closed; closed when the principal is fully repaid, reopened by borrowing more or deleting a repayment |
| created_at, updated_at | TEXT | UTC |

### transactions (rebuilt)

- `type` also allows `loan`, with new columns `loan_id` (FK → loans) and `loan_action` (borrow, repay, interest), both set if and only if the type is `loan`.
- CHECK: borrow and repay events have no category; interest has an expense category.
- New index `idx_transactions_loan (loan_id, transaction_date)`.

## Lending changes (migration 9, December 2026)

Money lent to people, managed per person (owner's request, December 2026). A loan you gave is still an `investments` row of type `loan_given`, with its own receivable ledger account; these columns and tables add the borrower's details, the interest terms, witnesses and labelled documents.

### people (new columns)

| Column | Type | Constraints / notes |
| --- | --- | --- |
| phone | TEXT NULL | 1–30 |
| address | TEXT NULL | 1–300 |
| relationship | TEXT NULL | 1–60 |
| description | TEXT NULL | 1–300 |
| notes | TEXT NULL | ≤ 2000 |

### investments (new columns, used by `loan_given`)

| Column | Type | Constraints / notes |
| --- | --- | --- |
| interest_method | TEXT NULL | `none`, `fixed`, `simple` or `compound`. Existing loans were set to `simple` when they had a rate, otherwise `none`. NULL only on rows restored from an older backup: read as `simple` with a rate, `none` without |
| interest_rate_period | TEXT NULL | `year` or `month`; `interest_rate_bps` is the rate for this period |
| agreed_amount | INTEGER NULL | ≥ 0 paise; for `fixed`: the total to be paid back |

### investment_attachments (new columns)

| Column | Type | Constraints / notes |
| --- | --- | --- |
| label | TEXT NULL | `collateral`, `security_deposit`, `agreement`, `id_proof` or `other` |
| note | TEXT NULL | ≤ 200 |

### person_attachments

The borrower's ID proofs. `person_id` FK → people ON DELETE CASCADE; `attachment_id` UNIQUE FK → attachments ON DELETE RESTRICT; `note` ≤ 200; `created_at`. PK (person_id, attachment_id).

### loan_witnesses

| Column | Type | Constraints / notes |
| --- | --- | --- |
| id | INTEGER | PK |
| investment_id | INTEGER | FK → investments ON DELETE CASCADE; indexed. Witnesses belong to one loan |
| name | TEXT | 1–60 |
| phone | TEXT NULL | 1–30 |
| address | TEXT NULL | 1–300 |
| created_at, updated_at | TEXT | UTC |

### witness_attachments

A witness's ID proofs. `witness_id` FK → loan_witnesses ON DELETE CASCADE; `attachment_id` UNIQUE FK → attachments ON DELETE RESTRICT; `created_at`. PK (witness_id, attachment_id).

Backups carry every new table and column; files stay sealed with the attachment key like all other attachments.

## EMI plans (migration 10, December 2026)

EMI plans for purchases financed by a bank loan or a merchant (including no-cost EMI). Card EMI keeps its own tables from migration 4 (`emi_plans`, `emi_installments`), so these tables use the `loan_emi_` prefix. Everything is additive: nothing existing changes meaning.

Spending is recorded as it is paid (ACCOUNTING_CONVENTIONS §4i): the down payment, each confirmed instalment, extra payments, charges and an early settlement are ordinary expense `transactions`. What is still to pay is not in the ledger; it is the sum of `loan_emi_events.outstanding_delta_paise`, which also gives it at any past date.

### loan_emi_plans

| Column | Type | Notes |
| --- | --- | --- |
| id | INTEGER PK | |
| name | TEXT | 1–80 characters |
| emi_type | TEXT | `bank_loan` or `merchant` |
| lender | TEXT NULL | bank, merchant or finance company, up to 60 |
| purchase_date | TEXT | ISO date |
| price_paise | INTEGER | > 0 |
| down_payment_paise | INTEGER | ≥ 0 and < price |
| down_payment_transaction_id | INTEGER NULL UNIQUE | FK → transactions (the down payment expense) |
| category_id | INTEGER | FK → categories (expense); used for the down payment, instalments, extra payments and settlement |
| source_account_id | INTEGER | FK → accounts: the bank, cash or card every instalment is paid from (fixed) |
| payment_method_id | INTEGER | FK → payment_methods; must fit the source |
| emi_paise | INTEGER | the current EMI (> 0) |
| tenure | INTEGER | 1–600; updated by a revised schedule |
| first_due_date | TEXT | ISO date, on or after the purchase |
| pay_day | INTEGER | 1–31; a shorter month uses its last day |
| annual_rate_bps | INTEGER NULL | 0–10000, as given by the lender |
| total_interest_paise, processing_fee_paise, other_charges_paise | INTEGER NULL | as given; information only |
| status | TEXT | `active`, `completed`, `closed_early` |
| closed_on | TEXT NULL | set exactly when closed early |
| notes | TEXT NULL | up to 2000 |
| reminders_on, reminders_paused, overdue_daily | INTEGER 0/1 | defaults 1, 0, 1 |
| reminder_days | TEXT | e.g. `1,3`; from 1, 2, 3, 5, 7, 10 |
| reminder_time | TEXT | `HH:MM`, default `09:00` |
| created_at, updated_at | TEXT | |

### loan_emi_instalments

`id`; `plan_id` FK → loan_emi_plans ON DELETE CASCADE; `number`; `original_due_date` (never changes); `due_date` (a rescheduled date); `amount_paise` > 0; `status` `pending` · `paid` · `bounced` · `replaced` (by a revised schedule) · `cancelled` (closed early); `paid_on`, `transaction_id` UNIQUE FK → transactions, `reference`, `note`; timestamps. A paid instalment always has its transaction and date. One live instalment (pending, paid or bounced) per number per plan (partial unique index); replaced and cancelled ones stay as history. "Upcoming", "Due today" and "Overdue" are read from a pending instalment's date and are never stored.

### loan_emi_events

The activity timeline: `kind` `created` · `down_payment` · `paid` · `payment_undone` · `bounced` · `charge` · `rescheduled` · `prepayment` · `revised` · `edited` · `closed_early`; `event_date`; `amount_paise`; `transaction_id` UNIQUE FK → transactions (payments, charges, extra payments, settlement); `outstanding_delta_paise` (how the event changed what is still to pay); `details` JSON (reason, charge kind, old and new dates, revised terms); `created_at`. Every recorded transaction of a plan is found here, on the instalment or as the plan's down payment. The transaction screens refuse to change its amount, date or account, or delete it.

### loan_emi_attachments

`plan_id` FK ON DELETE CASCADE; `attachment_id` UNIQUE FK → attachments ON DELETE RESTRICT; `label` `invoice` · `agreement` · `bank_document` · `receipt` · `other`; `note`; `created_at`.

Backups carry every new table (the backup dumps all tables), and attachment files stay sealed with the attachment key.

## Planned tables

The tables listed in MASTER_REQUIREMENTS §17 not shown above are **Planned**. They are designed and documented here in the phase that builds them, starting with the ledger in Phase 3.
