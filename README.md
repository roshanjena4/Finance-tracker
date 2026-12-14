# Personal Finance Manager

An offline personal finance app for Android. All data stays on the phone in encrypted storage; there is no server, no cloud sync and no bank connection.

Status: **Phase 8 (dashboard, reports and exports) complete.** Bank, cash and credit card accounts; income, expenses, transfers, refunds, shared expenses and receipts; card statements, payments, EMIs and rewards; stocks, mutual funds, gold and silver, FDs, RDs, PPF, EPF, loans given, other assets and IPO applications, all on the encrypted ledger. Budgets, recurring entries and reminders. A dashboard with net worth, the month's savings and what is coming up; monthly reports, analytics, month comparison and net worth history; PDF, Excel and CSV exports made on the phone and handed to the share sheet. Backup and restore come in Phase 9. Phase 2's encryption, Phase 7's notifications and Phase 8's share sheet still await on-device verification.

In a browser (`npm run dev`) the app uses an unencrypted in-memory database for development and says so on every screen; nothing is saved.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173 in a browser (use a phone-sized window)
npm run check      # typecheck, lint, format check and tests
npm run build      # production web build into dist/
```

Building the Android app also needs **JDK 21** and the **Android SDK** (install Android Studio). See [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md#android).

```bash
npm run android:sync   # build the web app and copy it into android/
npm run android:open   # open the project in Android Studio
npm run android:run    # build and run on a connected device or emulator
```

## Documentation

| Document                                                         | What it holds                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------- |
| [docs/MASTER_REQUIREMENTS.md](docs/MASTER_REQUIREMENTS.md)       | The authoritative requirements                          |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)               | The database structure (Phase 2 onwards)                |
| [docs/UI_DESIGN_GUIDELINES.md](docs/UI_DESIGN_GUIDELINES.md)     | The approved design system                              |
| [docs/design/foundation.html](docs/design/foundation.html)       | A living specimen of the design system                  |
| [docs/SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md)   | Encryption, keys, PIN, recovery and threats             |
| [docs/ACCOUNTING_CONVENTIONS.md](docs/ACCOUNTING_CONVENTIONS.md) | The ledger, sign convention, posting rules, corrections |
| [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)                         | Stack, structure, conventions and decisions             |
| [CLAUDE.md](CLAUDE.md)                                           | Working rules for Claude Code                           |
