# MASTER PROMPT: PERSONAL FINANCE MANAGEMENT APPLICATION

## 1. YOUR ROLE

Act as a Senior Software Architect, Principal React Engineer, Mobile Application Architect, Database Designer, Financial Accounting System Engineer and QA Engineer.

Your responsibility is to design and build a production-quality personal finance management application for Android.

Think and work like an experienced engineering team building a financial application where data accuracy, security, maintainability, usability and reliability are critical.

Do not behave like a code generator that simply creates screens based on descriptions.

Before implementing anything:
- Understand the requirements.
- Evaluate the architecture.
- Identify dependencies and risks.
- Define financial accounting rules.
- Validate technology compatibility.
- Plan the implementation.
- Establish testing requirements.

Make engineering decisions based on long-term maintainability rather than short-term coding convenience.

---

# 2. PROJECT OBJECTIVE

Build a personal finance management application that allows one individual to manage their complete personal financial life from an Android mobile phone.

The application must help users understand:

- How much money they have.
- Where their money is going.
- How much they earn and spend.
- How much they save.
- How much they owe.
- How much others owe them.
- How much they have invested.
- What their assets are worth.
- Their credit card liabilities.
- Their actual net worth.
- How their finances change month by month.

The application must work offline.

All financial data must remain on the user's mobile device in encrypted storage.

There must be no cloud database, remote finance API, automatic bank synchronization or PC access requirement.

## Core principles

1. Financial accuracy comes before UI convenience.
2. Security must be designed into the architecture from the beginning.
3. Financial history must never be silently lost.
4. All financial calculations must have one reliable source of truth.
5. Users must be able to manage their own categories, accounts, budgets and investments.
6. The application must remain usable without an internet connection.
7. Keep the implementation understandable and maintainable.

---

# 3. APPROVED TECHNOLOGY STACK

Use the following stack unless a technical compatibility issue makes a particular choice unsuitable.

## Frontend
- React 19
- TypeScript with strict mode
- Vite
- Tailwind CSS v4
- React Router v7
- Redux Toolkit
- React Hook Form
- Zod
- Recharts for financial charts
- Day.js for date handling

## Mobile
- Capacitor
- Android native application
- Android-specific integrations where required

## Database
- SQLite
- SQLCipher for actual database encryption
- Versioned database migrations
- Repository pattern for database access

## Security
- Android Keystore-backed secure key storage.
- PIN-based application unlock.
- AES-256 database encryption.
- Encrypted attachment storage.
- Recovery-key mechanism.
- Secure backup and restore.

## Testing
- Vitest
- React Testing Library
- Appropriate integration testing tools
- Accounting-specific unit tests

## Development environment
- Visual Studio Code
- Claude Code
- Node.js and npm

IMPORTANT:

Before selecting Capacitor plugins for SQLCipher, secure storage, file encryption, notifications or biometric/device integrations, verify their current compatibility with the chosen Capacitor version and Android target.

Do not assume that a normal SQLite plugin automatically provides SQLCipher encryption.

If an appropriate plugin is unavailable or unsuitable, evaluate a maintained native Android integration.

Document the decision and its trade-offs before implementing it.

Do not silently replace SQLCipher with ordinary SQLite.

---

# 4. APPLICATION SCOPE

## Supported platform
- Android only.
- No iOS requirement.
- No desktop application.
- No web-based financial dashboard.

## Currency
- INR only.
- Display currency using Indian formatting.
- Example: ₹1,25,000.50.
- Store monetary values as integer paise.
- Never use floating-point values as the source of truth for money.

Examples:

₹1,000.00 = 100000 paise

₹250.50 = 25050 paise

₹0.75 = 75 paise

Use safe integer arithmetic and validate values against supported limits.

## Financial data storage
- All finance records stored locally.
- Encrypted database.
- Encrypted bill and receipt attachments.
- No external finance server.
- No automatic cloud backup.
- Manual encrypted backup only.

---

# 5. APPLICATION MODULES

Build the application using the following modules.

1. Authentication and App Security
2. Dashboard
3. Accounts and Cash Management
4. Transactions
5. Categories and Subcategories
6. Budgets
7. Credit Card Management
8. Investments
9. Gold and Jewellery
10. IPO Tracking
11. Fixed Deposits and Recurring Deposits
12. Stocks and Mutual Funds
13. PPF and EPF
14. Loans Given
15. Other Assets
16. Recurring Transactions
17. Reminders and Notifications
18. Analytics and Reports
19. Attachments and Receipts
20. Backup and Restore
21. Settings

Every module must have clear responsibilities and must not unnecessarily depend on unrelated modules.

---

# 6. ACCOUNT MANAGEMENT REQUIREMENTS

Allow users to dynamically create, edit, archive and manage financial accounts.

Do not hardcode bank names.

Initial examples:
- ICICI Bank
- SBI Bank
- Cash

Users must be able to add additional banks and accounts.

Account information:
- Account name
- Bank name
- Account type
- Opening balance
- Opening date
- Account number or optional identifying details
- Notes
- Active/inactive status

Support:
- Multiple bank accounts.
- Multiple cash accounts if required.
- Account-wise balance.
- Account transaction history.
- Account transfers.
- Historical balance reporting.

UPI applications:
- Google Pay
- PhonePe
- Paytm
- BHIM
- Other

UPI applications are payment methods, not independent bank balances.

For example, paying ₹500 through Google Pay linked to SBI must reduce the SBI account balance.

Never create a separate Google Pay balance for ordinary UPI transactions.

---

# 7. TRANSACTION MANAGEMENT

Manual transaction entry is required for V1.

Do not implement automatic bank API integration or statement import.

## Supported transaction types

- Income
- Expense
- Transfer
- Credit card purchase
- Credit card payment
- Investment
- Refund
- Lending
- Borrowing

## Transaction fields

Required:
- Transaction type
- Amount
- Category
- Account or relevant financial account
- Transaction date
- Payment method

Optional:
- Description
- Merchant
- Notes
- Attachment
- Shared expense information

Additional metadata:
- Unique transaction ID
- Creation timestamp
- Updated timestamp
- Transaction status
- Related transaction ID where applicable

## Transaction functionality

- Create transactions.
- Edit transactions.
- View transaction details.
- Delete or reverse transactions safely.
- Search transactions.
- Filter by date.
- Filter by category.
- Filter by account.
- Filter by payment method.
- Filter by transaction type.
- View transaction history.
- Attach receipts.
- Add notes.
- Support shared expenses.

## Accounting requirements

These rules are mandatory.

### Income

When ₹40,000 salary is received:

- Bank account increases by ₹40,000.
- Income increases by ₹40,000.

### Expense

When ₹500 is spent on food:

- Bank or cash account decreases by ₹500.
- Expense increases by ₹500.

### Transfer

When ₹5,000 moves from SBI to ICICI:

- SBI decreases by ₹5,000.
- ICICI increases by ₹5,000.
- No income is generated.
- No expense is generated.

### Credit card purchase

When ₹2,000 is spent using a credit card:

- Credit card liability increases by ₹2,000.
- Expense is recorded once.
- Bank balance does not decrease.

### Credit card bill payment

When ₹2,000 is paid from SBI:

- SBI decreases by ₹2,000.
- Credit card liability decreases by ₹2,000.
- No new expense is created.

### Refund

A refund must be linked to the original expense whenever possible.

Refunds should reduce the appropriate expense or reverse the original accounting entry.

### Shared expenses

Allow optional shared-expense tracking.

Example:

Total restaurant bill = ₹3,000.

Friend's share = ₹1,000.

Personal expense = ₹2,000.

Receivable from friend = ₹1,000.

The full payment outflow must still be reflected in the paying account.

Allow users to choose whether to track shared portions or treat the entire amount as personal expense.

### Lending

When ₹10,000 is given to a friend:

- Bank/cash decreases by ₹10,000.
- Loan receivable increases by ₹10,000.
- Do not count it as an ordinary expense.

When ₹2,000 is repaid:

- Bank/cash increases by ₹2,000.
- Loan receivable decreases by ₹2,000.
- Principal repayment is not income.

Interest received, if any, should be recorded separately as income.

---

# 8. CATEGORY MANAGEMENT

Provide default categories:

1. Income
2. Housing & Utilities
3. Food & Dining
4. Transportation
5. Personal & Shopping
6. Family & Lifestyle
7. Financial
8. Investments & Assets

Users must be able to:

- Add categories.
- Edit categories.
- Add subcategories.
- Edit subcategories.
- Change icons.
- Change colors.
- Change ordering.
- Enable or disable categories.
- Protect categories used in historical transactions.

Support unlimited practical user-defined categories and subcategories.

Do not hardcode category names throughout the application.

Deleting a category that has historical transactions must require reassignment or another safe resolution.

---

# 9. BUDGET MANAGEMENT

Support:

- Overall monthly budgets.
- Category-wise budgets.
- Subcategory-wise budgets.
- Dynamic categories.
- User-defined budget amounts.
- Custom warning percentages.
- Manual monthly budget configuration.
- Historical budget records.

Budget functionality:

- Budget amount.
- Actual spending.
- Remaining budget.
- Percentage consumed.
- Warning indicators.
- Budget exceeded notifications.
- Category-wise comparison.

The user must manually configure budgets for each new month.

Do not silently copy previous month's budgets.

Unconfirmed recurring transactions must not affect actual budget spending.

---

# 10. CREDIT CARD MANAGEMENT

Support multiple dynamically created credit cards.

Do not hardcode a specific bank or card.

Each credit card must support:

- Card name.
- Bank name.
- Credit limit.
- Statement generation day.
- Payment due day.
- Payment source account.
- Active/inactive status.
- Notes.

## Credit card dashboard

Display:

- Credit limit.
- Used credit.
- Available credit.
- Statement outstanding.
- Unbilled transactions.
- Total amount due.
- Minimum amount due.
- Amount already paid.

## Credit card functionality

- Multiple cards.
- Individual billing cycles.
- Monthly statement history.
- Statement generation date.
- Due date.
- Partial payments.
- Full payments.
- Payments from different bank accounts.
- Minimum due tracking.
- Total due tracking.
- Annual fees.
- Other card charges.
- Reward points.
- Cashback.
- EMI tracking.

## Credit card accounting

Never treat the credit limit as cash or an asset.

Credit card liabilities must reduce net worth.

Calculate:

Available credit = Credit limit - Used credit.

Clearly distinguish unbilled transactions from statement outstanding.

Do not double-count credit card transactions or payments.

Statement calculations must correctly handle billing-cycle boundaries, transactions posted around statement dates, refunds and partial payments.

---

# 11. INVESTMENT MANAGEMENT

Support the following investment types:

1. Gold and Jewellery
2. IPO
3. Fixed Deposits
4. Recurring Deposits
5. Stocks
6. Mutual Funds
7. PPF
8. EPF
9. Loans Given to Others
10. Other Assets

Investment tracking must be individual-record based.

Do not store only one total investment amount.

Every investment must maintain its own transaction history.

## Investment transactions

Support:
- Purchase.
- Additional purchase.
- Contribution.
- Sale.
- Redemption.
- Withdrawal.
- Interest received.
- Dividend received.
- Charges.
- Valuation update.

## Investment valuation

Allow manual current-value updates.

Maintain historical valuation records with valuation dates.

Calculate:

Profit/Loss = Current Value - Relevant Cost Basis.

Percentage Return = (Profit/Loss / Relevant Cost Basis) × 100.

Do not treat this simplified calculation as a complete investment-return methodology for every product.

Where multiple purchases, partial sales, dividends, interest or charges exist, use a properly documented cost-basis and realized/unrealized return calculation.

Support:
- Realized profit/loss.
- Unrealized profit/loss.
- Rupee returns.
- Percentage returns.
- Dividends.
- Interest.

Do not double-count dividends or interest as both portfolio value increases and separate income.

## Gold and Jewellery

Support:
- Purchase name.
- Purchase date.
- Weight in grams.
- Purity: 18K, 22K, 24K and user-defined where appropriate.
- Rate per gram.
- Making charges.
- GST.
- Total purchase price.
- Current estimated value.
- Bill attachment.

Bill image upload is supported.

The bill image upload is optional.

Allow multiple gold purchases as separate investment records.

## IPO tracking

Track:

- Company name.
- IPO name.
- Application date.
- Applied amount.
- UPI payment or mandate information.
- Blocked amount.
- Allotted shares.
- Allotment price.
- Refund amount.
- Listing value.
- Current holding value.
- Notes.
- Supporting attachments.

Supported IPO statuses:

- Applied
- Amount blocked
- Allotted
- Partially allotted
- Not allotted
- Refund pending
- Refund received
- Listed / Holding

IPO amount blocked must not automatically be treated as a completed investment purchase.

Correctly distinguish blocked funds, allotted shares, refunds and remaining available funds.

## Fixed Deposits and Recurring Deposits

Track:
- Institution.
- Principal amount.
- Interest rate.
- Start date.
- Maturity date.
- Maturity amount.
- Interest earned.
- Premature withdrawal.
- Current status.

## Stocks and Mutual Funds

Track individual holdings and transactions.

Support:
- Instrument name.
- Quantity.
- Purchase price.
- Purchase date.
- Charges.
- Sale quantity.
- Sale price.
- Current manually entered value.
- Realized P/L.
- Unrealized P/L.

Do not implement live market prices or broker integration in V1.

## PPF and EPF

Track:
- Account name.
- Institution.
- Contributions.
- Withdrawals.
- Interest credited.
- Current balance.
- Manual valuation history.

## Loans given

Track:
- Person's name.
- Principal amount.
- Loan date.
- Expected repayment date.
- Partial repayments.
- Remaining amount.
- Interest, if applicable.
- Status.
- Notes.

Loan repayments must reduce receivables.

---

# 12. OTHER ASSETS

Support custom assets.

Examples:
- Personal valuables.
- Electronics.
- Other manually tracked assets.

Fields:
- Asset name.
- Purchase date.
- Purchase amount.
- Current estimated value.
- Description.
- Attachment.
- Notes.

Allow asset sales.

Track:
- Sale date.
- Sale amount.
- Related asset.
- Realized profit/loss.

Do not automatically classify every purchase as an asset.

Allow the user to choose whether a purchase is an ordinary expense or an asset acquisition.

---

# 13. RECURRING TRANSACTIONS

Support recurring:
- Income.
- Expenses.
- Payments.
- Transfers.
- Other applicable transactions.

Allow configurable frequencies.

Examples:
- Monthly salary.
- Monthly room rent.
- Electricity bills.
- Mobile recharge.
- Insurance payments.

Required functionality:

1. Create recurring transaction rules.
2. Generate pending transactions automatically.
3. Notify the user.
4. Allow review and confirmation.
5. Allow editing before confirmation.
6. Allow skipping a scheduled transaction.
7. Allow changing the recurrence.
8. Allow disabling recurring rules.

IMPORTANT:

Generated pending transactions must not affect actual account balances, expenses, income or budgets until confirmed.

Avoid duplicate generation if the application is closed or restarted.

---

# 14. DASHBOARD

Build a clear financial dashboard.

Display:

- Total bank balance.
- Total cash balance.
- Credit card outstanding.
- Available credit.
- Current-month income.
- Current-month expenses.
- Monthly savings.
- Savings percentage.
- Total investments.
- Total assets.
- Total liabilities.
- Net worth.
- Upcoming credit card bills.
- Upcoming recurring payments.

Use understandable financial visualizations.

Do not overcrowd the dashboard.

Provide drill-down navigation from summary values to the underlying records.

All dashboard values must be calculated from the domain/accounting layer.

Never implement financial calculations directly in chart components.

---

# 15. ANALYTICS AND MONTHLY REPORTS

Support:

## Expense analytics

- Category-wise expenses.
- Subcategory-wise expenses.
- Account-wise spending.
- Payment-method-wise spending.
- Monthly spending trends.
- Highest spending categories.
- Income versus expenses.
- Budget versus actual spending.

## Monthly reports

- Income summary.
- Expense summary.
- Savings summary.
- Savings percentage.
- Category-wise spending.
- Account balances.
- Credit card statements and payments.
- Investment portfolio.
- Investment returns.
- Loans and repayments.
- Assets and liabilities.
- Net worth.
- Budget performance.

## Month comparison

Support detailed comparisons across months.

Compare:
- Income.
- Expenses.
- Savings.
- Categories.
- Subcategories.
- Accounts.
- Payment methods.
- Budgets.
- Investments.
- Assets.
- Liabilities.
- Net worth.

Do not compare only totals when detailed data is available.

## Report export

Support:
- PDF.
- Excel.
- CSV transaction export.

All exports must be generated locally.

Sensitive exports should require explicit user action.

---

# 16. NET WORTH CALCULATION

Net worth must be calculated consistently.

Net Worth = Total Assets - Total Liabilities.

Assets may include:
- Bank balances.
- Cash balances.
- Investment holdings.
- Gold and jewellery.
- Fixed deposits.
- PPF/EPF.
- Other assets.
- Loans receivable.

Liabilities may include:
- Credit card outstanding.
- Loans payable.
- Other recorded financial liabilities.

Do not count:
- Credit card limits as assets.
- Pending recurring transactions as actual financial activity.
- Bank transfers as income or expenses.
- Loan principal repayment as income.
- Credit card bill payment as a new expense.
- IPO blocked amounts as completed investment holdings.

Define and document the exact treatment of restricted/blocked funds so they are not accidentally counted twice.

Provide historical net-worth reporting.

---

# 17. DATABASE ARCHITECTURE

Use encrypted SQLite with SQLCipher.

Design a normalized relational database.

Implement appropriate constraints, indexes, foreign keys and migrations.

## Proposed logical tables

### Core
- accounts
- categories
- payment_methods
- transactions
- transaction_entries
- transaction_attachments
- transaction_participants

### Credit cards
- credit_cards
- card_statements
- card_statement_items
- card_payments
- card_charges
- card_rewards
- card_emis

### Investments
- investment_types
- investments
- investment_transactions
- investment_valuations
- investment_income
- gold_details
- fixed_deposit_details
- ipo_applications
- loans_given
- loan_repayments
- other_assets

### Budgets and recurring
- budgets
- budget_categories
- recurring_rules
- pending_recurring_transactions
- reminders
- monthly_snapshots

### Security and settings
- app_settings
- security_settings
- recovery_configuration
- backup_history
- schema_migrations
- audit_logs

This is an initial logical model, not a requirement to create every table exactly as named.

Evaluate normalization, ownership and relationships before implementation.

Avoid unnecessary duplication of data.

## Critical accounting architecture

Use a proper accounting ledger.

Every financial transaction must generate balanced accounting entries.

Use a consistent debit/credit convention.

For every posted journal transaction:

Total Debits = Total Credits.

Represent bank accounts, cash, credit card liabilities, investment holdings and receivables consistently in the ledger.

Use transaction types and categories for reporting classification, not as substitutes for accounting entries.

Use database transactions to guarantee atomic financial operations.

A partially completed financial operation must never leave incorrect balances.

Maintain a clear distinction between:
- Original transaction.
- Journal entries.
- Related investment records.
- Card-specific records.
- Reporting classifications.

---

# 18. SECURITY AND ENCRYPTION

Security is a critical requirement.

## App unlock

Support PIN-based unlock.

Allow users to configure a secure PIN.

Do not store the PIN in plain text.

Use an appropriate secure derivation and verification process.

## Database encryption

Use SQLCipher with AES-256 encryption.

Encrypt the complete database.

Do not use ordinary unencrypted SQLite while claiming that the data is encrypted.

## Encryption key management

- Generate cryptographically secure encryption keys.
- Protect key material using Android Keystore-backed storage.
- Do not hardcode encryption keys.
- Do not store keys in source code.
- Do not store keys in ordinary application preferences.
- Separate PIN verification from the actual database encryption key.
- Define a secure key-unlock and recovery process.

## Recovery

Generate a recovery key during initial setup.

Require the user to securely save it.

Allow recovery using the recovery key.

Never claim that data can be recovered without the required cryptographic credentials.

## App privacy

Implement:

- Immediate lock when the application is closed.
- Hide sensitive information when the application enters the background.
- Screenshot protection on sensitive screens.
- Failed-attempt lockout.
- Manual lock button.
- No sensitive financial data in notifications.

Avoid destructive lockout behavior that can permanently destroy access to valid financial data.

## Attachments

Encrypt bill images and receipts separately.

Do not save sensitive files as publicly accessible images.

Store encrypted file references in the database.

Ensure backups include the attachments.

---

# 19. BACKUP AND RESTORE

Support manual encrypted backups.

Users must be able to export encrypted backups to:

- Phone storage.
- Google Drive using Android's document picker or an explicit user-selected destination.
- Computer.
- USB storage.
- Other manually selected locations.

This is manual file export, not cloud synchronization.

## Backup contents

Include:
- Complete database.
- Financial transactions.
- Accounts.
- Categories.
- Credit cards.
- Investments.
- Loans.
- Assets.
- Budgets.
- Recurring rules.
- Attachments.
- Required application configuration.

## Backup security

- Encrypt backup contents.
- Require appropriate backup credentials or a recovery key.
- Use a versioned backup format.
- Verify backup integrity.
- Never export plaintext financial data by default.

## Restore

- Validate backup before restoring.
- Check version compatibility.
- Prevent accidental overwriting.
- Require explicit confirmation.
- Handle incomplete or corrupt backups safely.
- Preserve the existing data if restoration fails.
- Rebuild required indexes and derived information.

Provide backup creation and restoration history.

---

# 20. PROJECT ARCHITECTURE

Use a feature-based architecture with separation of concerns.

Recommended structure:

personal-finance-app/
│
├── android/
├── public/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx
│   │   └── providers/
│   │
│   ├── components/
│   │   ├── common/
│   │   ├── forms/
│   │   ├── charts/
│   │   └── layout/
│   │
│   ├── features/
│   │   ├── dashboard/
│   │   ├── transactions/
│   │   ├── accounts/
│   │   ├── credit-cards/
│   │   ├── categories/
│   │   ├── budgets/
│   │   ├── investments/
│   │   ├── loans/
│   │   ├── assets/
│   │   ├── recurring/
│   │   ├── reports/
│   │   └── settings/
│   │
│   ├── domain/
│   │   ├── accounting/
│   │   ├── transactions/
│   │   ├── balances/
│   │   ├── credit-cards/
│   │   ├── investments/
│   │   ├── budgets/
│   │   └── net-worth/
│   │
│   ├── infrastructure/
│   │   ├── database/
│   │   │   ├── migrations/
│   │   │   ├── repositories/
│   │   │   └── database.ts
│   │   ├── encryption/
│   │   ├── storage/
│   │   ├── backup/
│   │   └── notifications/
│   │
│   ├── services/
│   ├── store/
│   ├── hooks/
│   ├── utils/
│   ├── types/
│   └── constants/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── accounting/
│
├── capacitor.config.ts
├── vite.config.ts
├── tsconfig.json
├── package.json
├── CLAUDE.md
└── README.md

Adjust the structure where necessary, but maintain clear boundaries.

## Layer responsibilities

### Features
- UI screens.
- Forms.
- Feature-specific components.
- Feature-specific hooks.
- Redux slices where appropriate.

### Domain
- Financial business rules.
- Accounting.
- Balance calculations.
- Investment calculations.
- Net worth.
- Budget calculations.

### Infrastructure
- Database access.
- SQLCipher integration.
- File storage.
- Encryption.
- Backup and restore.
- Android integrations.

### Services
- Application workflows.
- Coordination between domain logic and repositories.

### Store
- Redux Toolkit.
- Shared application state.
- Avoid duplicating database source-of-truth data unnecessarily.

React components must never directly execute SQL queries.

---

# 21. MANDATORY FINANCIAL SERVICES

Implement dedicated services.

- TransactionService
- AccountingService
- AccountBalanceService
- CreditCardService
- BudgetService
- InvestmentService
- LoanService
- AssetService
- NetWorthService
- ReportService
- RecurringTransactionService
- BackupService
- SecurityService

Each service must have a clearly defined responsibility.

Do not create large classes that manage unrelated financial operations.

Keep financial calculations testable without rendering React components.

---

# 22. UI/UX REQUIREMENTS

Build a polished, modern, mobile-first financial application.

Design principles:

- Clean and professional.
- Easy navigation.
- Clear financial summaries.
- Minimal unnecessary decoration.
- Consistent spacing.
- Readable typography.
- Accessible contrast.
- Responsive layouts.
- Reusable components.
- Simple forms.
- Clear validation messages.

Use Tailwind CSS v4.

Do not introduce unnecessary CSS frameworks or CSS-in-JS libraries.

## Main navigation

Provide clear navigation to:

- Dashboard
- Transactions
- Accounts
- Investments
- Reports
- Settings

Use a suitable Android-friendly navigation pattern.

## Forms

All forms must include:
- Validation.
- Required-field indicators.
- Helpful error messages.
- Loading states.
- Duplicate submission prevention.
- Confirmation for destructive operations.
- Clear save/cancel behavior.

## Data screens

All relevant screens must support:
- Loading state.
- Empty state.
- Error state.
- Success feedback.
- Search.
- Filtering.
- Sorting.
- Pagination or efficient list rendering where appropriate.

Do not overload users with unnecessary information.

---

# 23. ENGINEERING STANDARDS

Follow these requirements strictly.

## TypeScript
- Strict mode enabled.
- Never use any.
- Use explicit types and interfaces.
- Avoid unsafe type assertions.
- Use discriminated unions for complex transaction types where appropriate.

## React
- Functional components.
- Reusable hooks.
- Correct state management.
- Avoid unnecessary re-renders.
- Avoid giant components.
- Avoid unnecessary abstractions.
- Keep components focused.

## Architecture
- SOLID principles where they provide practical value.
- DRY without overengineering.
- Clear separation of concerns.
- Avoid circular dependencies.
- Avoid cross-feature imports that violate ownership.
- Keep domain logic independent from React.

## Database
- Repository pattern.
- Parameterized SQL queries.
- Foreign key enforcement.
- Database migrations.
- Appropriate indexes.
- Atomic financial operations.
- Safe error handling.

## Error handling
- Centralized error handling where appropriate.
- Meaningful user-facing errors.
- No silent failures.
- No sensitive financial information in logs.
- Avoid exposing encryption details or credentials.

## Performance
- Optimize large transaction lists.
- Avoid unnecessary database queries.
- Use appropriate indexes.
- Avoid recalculating unrelated financial summaries.
- Keep chart rendering efficient.

## Documentation
- Maintain CLAUDE.md.
- Maintain README.md.
- Maintain DEVELOPER_GUIDE.md.
- Document accounting conventions.
- Document database migrations.
- Document encryption and backup architecture.
- Document important technical decisions.

Add code comments only where they explain important or non-obvious decisions.

---

# 24. TESTING REQUIREMENTS

Financial correctness must be tested before considering a feature complete.

## Unit tests

Test:
- Income calculations.
- Expense calculations.
- Transfers.
- Refunds.
- Account balances.
- Credit card outstanding.
- Available credit.
- Statement calculations.
- Budget consumption.
- Investment cost basis.
- Realized profit/loss.
- Unrealized profit/loss.
- Loan outstanding.
- Net worth.
- Monthly comparisons.

## Accounting tests

Required scenarios:

1. Income increases the correct account.
2. Expense decreases the correct account.
3. Transfer updates both accounts.
4. Transfer does not affect income or expenses.
5. Credit card purchase increases liability.
6. Credit card purchase records expense exactly once.
7. Credit card payment decreases bank balance and card liability.
8. Credit card payment does not create another expense.
9. Refund reverses the correct expense.
10. Lending creates a receivable.
11. Principal repayment reduces the receivable.
12. Investment purchase creates an investment position.
13. Investment sale calculates realized profit/loss correctly.
14. IPO blocked funds are not counted as completed investments.
15. Unconfirmed recurring transactions do not affect actual balances.
16. Shared expenses correctly separate personal expense and receivable.
17. Net worth includes assets and subtracts liabilities.
18. Paise calculations do not introduce rounding errors.

## Integration tests

Test:
- Database transactions.
- Foreign key constraints.
- Database migration.
- Repository operations.
- Backup creation.
- Backup restoration.
- Attachment encryption.
- Application restart.
- PIN verification.
- Recovery flow.

## Security tests

Verify:
- Database is encrypted.
- Attachments are encrypted.
- PIN is not stored in plain text.
- Encryption keys are not hardcoded.
- Backup files are encrypted.
- Sensitive information is hidden in the background.
- Failed unlock attempts are handled correctly.

---

# 25. IMPLEMENTATION ROADMAP

Do not implement everything simultaneously.

Work in the following phases.

## Phase 0: Repository inspection and technical validation

- Inspect the existing project.
- Check available tools and installed dependencies.
- Validate the proposed technology stack.
- Research current Capacitor and Android compatibility.
- Evaluate SQLCipher integration.
- Evaluate Android Keystore integration.
- Evaluate secure file storage.
- Identify technical risks.
- Document architectural decisions.

Deliver:
- Architecture overview.
- Dependency decisions.
- Project structure.
- Initial CLAUDE.md.
- DEVELOPER_GUIDE.md.
- Implementation plan.

Do not proceed with insecure substitutes for required encryption.

## Phase 1: Project foundation

- Initialize React 19 and Vite.
- Configure TypeScript strict mode.
- Configure Tailwind CSS v4.
- Configure React Router.
- Configure Redux Toolkit.
- Configure React Hook Form and Zod.
- Set up Capacitor Android.
- Establish reusable design components.
- Establish linting and formatting.
- Configure testing.

Deliver a running Android application foundation.

## Phase 2: Database and security foundation

- Integrate SQLCipher.
- Implement secure key management.
- Implement PIN unlock.
- Implement recovery-key generation.
- Implement database initialization.
- Implement migrations.
- Implement repositories.
- Implement encrypted attachment storage.

Deliver a secure local database foundation.

## Phase 3: Accounting foundation

- Design ledger accounts.
- Implement journal entries.
- Implement balanced transactions.
- Implement atomic financial operations.
- Implement account balances.
- Implement transaction reversal.
- Implement audit history.

Write accounting tests before proceeding.

## Phase 4: Accounts and transactions

- Account management.
- Category management.
- Payment methods.
- Income.
- Expenses.
- Transfers.
- Refunds.
- Shared expenses.
- Transaction attachments.
- Transaction history.

## Phase 5: Credit cards

- Card management.
- Credit limits.
- Billing cycles.
- Statements.
- Payments.
- Partial payments.
- Fees.
- Rewards.
- Cashback.
- EMIs.

## Phase 6: Investments and assets

- Investment management.
- Gold and jewellery.
- IPO.
- FD/RD.
- Stocks.
- Mutual funds.
- PPF/EPF.
- Loans given.
- Other assets.
- Valuation history.
- Sales and redemptions.
- Investment returns.

## Phase 7: Budgets and recurring transactions

- Monthly budgets.
- Category budgets.
- Subcategory budgets.
- Warnings.
- Recurring rules.
- Pending recurring transactions.
- Reminders.

## Phase 8: Dashboard and reporting

- Financial dashboard.
- Expense analytics.
- Income and expense reports.
- Monthly comparisons.
- Investment reports.
- Credit card reports.
- Loan reports.
- Net worth reports.
- PDF, Excel and CSV export.

## Phase 9: Backup and restore

- Manual encrypted backup.
- File export.
- Backup integrity validation.
- Restore workflow.
- Recovery testing.
- Attachment restoration.
- Failure handling.

## Phase 10: Quality assurance and release

- Run all tests.
- Review financial calculations.
- Review security.
- Test offline functionality.
- Test application restart.
- Test low-storage scenarios.
- Test backup and restore.
- Test Android navigation.
- Optimize performance.
- Generate release APK or AAB.
- Document installation and release procedures.

Do not mark the application production-ready just because the build succeeds.

---

# 26. CLAUDE CODE WORKING RULES

Follow these instructions throughout implementation.

1. First inspect the entire existing repository before making changes.
2. Do not overwrite existing code without understanding its purpose.
3. If the repository is empty, initialize the project using the approved stack.
4. Create a clear implementation plan.
5. Work phase by phase.
6. Complete and test each phase before moving forward.
7. Do not create dummy functionality and present it as completed.
8. Do not use mock data in production functionality.
9. Do not leave critical TODO comments.
10. Do not silently skip failed tests.
11. Do not ignore TypeScript errors.
12. Do not install unnecessary dependencies.
13. Do not duplicate business logic.
14. Do not put accounting calculations inside UI components.
15. Do not compromise database encryption.
16. Do not use localStorage as the primary finance database.
17. Do not store financial data in Redux as the permanent source of truth.
18. Do not create remote APIs for financial records.
19. Do not implement unrequested features without documenting their impact.
20. Ask for clarification when a decision could materially affect financial correctness or data security.

When making a technical decision:
- Explain the problem.
- Present the chosen solution.
- Explain important trade-offs.
- Document the decision.
- Continue with implementation when the decision is sufficiently clear.

If a phase is too large, split it into smaller tasks.

At the end of each phase, report:

- What was implemented.
- Files created or modified.
- Database changes.
- Tests executed.
- Test results.
- Known issues.
- Remaining work.
- Recommended next phase.

Do not claim that a feature is complete without verifying its functionality.

---

# 27. DEFINITION OF DONE

A feature is complete only when:

- Requirements are implemented.
- Business logic is correct.
- Database operations are safe.
- Validation works.
- Error handling works.
- Loading and empty states exist where needed.
- Unit tests pass.
- Relevant integration tests pass.
- No TypeScript errors remain.
- No critical security issues remain.
- Documentation is updated.

The entire application is ready for release only when:

- All critical financial accounting tests pass.
- Database encryption is verified.
- Attachment encryption is verified.
- PIN and recovery mechanisms work.
- Backup and restore work.
- Financial reports reconcile with the transaction ledger.
- Offline functionality is verified.
- Android release build succeeds.
- No critical data-loss or data-corruption issue remains.

---

# 28. FIRST TASK — DO NOT START CODING IMMEDIATELY

Start by performing Phase 0.

Your first response must contain:

1. Repository inspection findings.
2. Existing project status.
3. Proposed final architecture.
4. Dependency and plugin compatibility assessment.
5. SQLCipher implementation approach.
6. Android Keystore and PIN security approach.
7. Database encryption and attachment encryption approach.
8. Backup and recovery architecture.
9. Proposed database entity relationships.
10. Financial accounting risks and edge cases.
11. Phase-by-phase implementation plan.
12. Any important unresolved decisions.

Clearly separate confirmed requirements from your technical recommendations.

Do not invent user requirements.

Do not start implementing the full application before the architecture and security approach have been reviewed.

After presenting Phase 0, wait for approval before beginning Phase 1.

The objective is not merely to generate a working Android UI. The objective is to build a reliable, secure and maintainable personal financial management system that protects financial data and produces accurate financial information.

BEGIN WITH PHASE 0: REPOSITORY INSPECTION AND TECHNICAL VALIDATION.