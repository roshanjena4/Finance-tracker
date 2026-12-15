# Developer guide

How the project is built, how it is organised and why. Read [docs/MASTER_REQUIREMENTS.md](docs/MASTER_REQUIREMENTS.md) first; it wins any conflict with this guide.

## 1. Stack and versions

| Area              | Choice                                                      | Version         |
| ----------------- | ----------------------------------------------------------- | --------------- |
| UI                | React, TypeScript (strict)                                  | 19.3, 6.0       |
| Build             | Vite, @vitejs/plugin-react                                  | 8.4, 6.3        |
| Styling           | Tailwind CSS (via @tailwindcss/vite)                        | 4.3             |
| Routing           | React Router                                                | 7.18            |
| State             | Redux Toolkit, React Redux                                  | 2.16, 9.3       |
| Forms             | React Hook Form, Zod, @hookform/resolvers                   | 7.93, 4.6, 7.0  |
| Charts            | Recharts                                                    | 3.11            |
| Dates             | Day.js                                                      | 1.11            |
| Native            | Capacitor (core, android, cli), @capacitor/app              | 8.7, 8.1        |
| Database          | @capacitor-community/sqlite (SQLCipher 4.17 on Android)     | 8.1.1           |
| Files             | @capacitor/filesystem (private app storage)                 | 8.1.6           |
| Dev/test database | sql.js (in-memory SQLite, never in production builds)       | 1.17            |
| Icons             | lucide-react                                                | 1.91            |
| Fonts             | @fontsource Wix Madefor Display and Text (bundled, offline) | 5.3             |
| Class helpers     | clsx, tailwind-merge                                        | 2.1, 3.7        |
| Tests             | Vitest, Testing Library, jsdom                              | 5.1, 16.3, 31.3 |
| Lint and format   | ESLint (typescript-eslint strict type-checked), Prettier    | 10.17, 3.10     |

### Version decisions (December 2026)

- **Capacitor 8, not 9.** Capacitor 9.0 was released on 30 November 2026. The SQLCipher plugin the database phase depends on, `@capacitor-community/sqlite` 8.1.1, is built for Capacitor 8 and is not yet confirmed on 9. Staying on 8 keeps the encryption path open (MASTER_REQUIREMENTS §3: verify plugin compatibility first). Revisit when the plugin supports 9.
- **TypeScript 6.0, not 7.0.** typescript-eslint 8.75 supports TypeScript below 6.1. Revisit when it supports 7.
- **React Router 7, not 8.** The requirements name v7; there is no technical reason to depart from it.
- **No `@capacitor/status-bar`.** Capacitor 8 has a built-in `SystemBars` API that styles both the status bar and the navigation bar.
- **No framer-motion yet.** The first Skiper UI component (the theme switch) was adapted with CSS transforms, so the animation library was not needed. It will be added only when a component genuinely requires it (UI_DESIGN_GUIDELINES §24).

### Android toolchain

- `minSdkVersion` 24 and `target/compileSdkVersion` 36 (Capacitor 8 defaults). The minimum may rise in Phase 2 once SQLCipher and Keystore requirements are confirmed.
- **Android Studio, JDK 21 and the Android SDK are not installed on this development machine, by the owner's decision (14 December 2026).** Work here is verified with the web build, unit and integration tests in jsdom, and the browser at phone width. The Android project is kept synced (`npm run android:sync`) but is built and run on a device elsewhere. Native-only behaviour (SQLCipher, Keystore, FLAG_SECURE, the back button, safe areas) must therefore be designed behind interfaces with web or test doubles, and each phase report lists what still needs on-device verification.

## 2. Project structure

```
src/
  app/            App, router, providers, Android back-stack
  components/
    common/       Button, IconButton, AmountText, Badge, Banner, EmptyState, ErrorState,
                  SkeletonRows, Spinner, SegmentedControl, Overlay (ConfirmDialog, BottomSheet)
    forms/        TextField, CurrencyField (+ currency-input helpers)
    layout/       AppShell, TopBar, MainNav (bottom bar and rail)
    ui/skiper/    Adapted Skiper UI components (theme transition, theme toggle icon)
  features/       One folder per module; screens and feature-only components
  domain/         Rules independent of React: money/, security/, accounting/, transactions/, cards/, investments/,
                  budgets/, recurring/, reminders/, reporting/
  services/       Workflows: SecurityService, AttachmentService, AccountingService,
                  AccountBalanceService, AccountService, CategoryService,
                  PaymentMethodService, TransactionService, CreditCardService,
                  InvestmentService, IpoService, PeopleService, NetWorthService,
                  BudgetService, RecurringService, ReminderService, NotificationService,
                  ReportService, ExportService, BackupService, LoanService, theme mode
  app/data/       FinanceProvider (services while unlocked), useLoad (reloads after changes) and
                  BackgroundWork (creates due recurring entries on unlock; after each change
                  notifies budget crossings and reschedules device notifications)
  __tests__/accounting/  The mandatory accounting scenarios and ledger-integrity tests
  infrastructure/
    crypto/       WebCrypto: AES-256-GCM, PBKDF2, HKDF, recovery key, key escrow
    database/     Driver interface, SQLCipher and sql.js drivers, migrations, repositories
    storage/      Private file stores (Capacitor and in-memory)
    backup/       The encrypted backup file format (.pfmbackup)
    platform/     Android vs development platform; database key store
  store/          Redux: UI state only
  hooks/          Shared hooks
  constants/      Navigation and other fixed configuration
  styles/         tokens.css (design tokens) and app.css (Tailwind + base)
  utils/          cn()
tests/            Test setup; integration and accounting suites arrive with Phases 2 and 3
android/          Capacitor native project
docs/             Requirements, schema, design guidelines and the design specimen
```

Unit tests sit next to the code they test (`*.test.ts(x)`).

### Boundaries

- **No SQL in UI.** ESLint forbids `@/infrastructure/*` imports from `components/` and `features/`. UI calls services; services use repositories.
- **No money maths in components.** Components receive paise and render them with `AmountText`. Parsing and formatting live in `src/domain/money`.
- **Redux holds UI state only** (today: the theme mode). Financial records will live in the encrypted database, never in Redux as the source of truth.

## 3. Conventions

### Migrations

Append a new file in `src/infrastructure/database/migrations/` and add it to `index.ts`; never edit a released one. To change a table's constraints, set `rebuildsTables: true` and follow migration 4's pattern (see DATABASE_SCHEMA.md). Test the upgrade path with data, as `migrator.test.ts` does for version 3 → 4.

### Money

- Every amount is an integer number of **paise** (`Paise` type). Never a float.
- `parseRupeesToPaise` parses typed text on the digit string; `formatINR`, `formatINRInline`, `formatINRCompact` and `speakINR` format it. All are tested in `src/domain/money/money.test.ts`.
- The supported range is ±₹99,99,99,99,999.99 (`MAX_ABS_PAISE`).

### Styling

- Every colour, font, size, radius and duration comes from `src/styles/tokens.css`. `app.css` maps tokens into Tailwind with `@theme inline` and **removes Tailwind's default palette**, so `bg-red-500` and similar do not exist.
- Use token utilities: `bg-paper`, `text-ink`, `text-muted`, `bg-accent`, `text-owed-text`, `rounded-card`, `text-figure` and so on. Spacing uses Tailwind's 4px scale on our steps only: 0.5, 1, 2, 3, 4, 6, 10, 16.
- Never `transition-all`; list the properties. Animate only transform and opacity (clip-path for the theme reveal).
- Light is `:root`; dark is `[data-mode="dark"]`, or the system preference when no mode is set.

### Components

- Follow [UI_DESIGN_GUIDELINES.md](docs/UI_DESIGN_GUIDELINES.md) §18. One primary button per screen or dialog.
- Icon-only buttons use `IconButton`, which requires a `label`.
- Destructive actions use `ConfirmDialog` with a verb as the confirm label.
- Overlays register with the back stack, so Android back closes them first.
- Destinations that are not built show `NotBuiltYet`. Never show sample data as if it were real.

### Skiper UI

Free components only, adapted to tokens and our motion and accessibility rules, kept in `src/components/ui/skiper/` with a header naming the source and the changes. Credit is shown in Settings › About. See UI_DESIGN_GUIDELINES §24.

## 4. Security decisions in Phase 1

| Decision                                                                             | Where                                                                                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Android Auto Backup and device transfer disabled; backup rules exclude everything    | `android/app/src/main/AndroidManifest.xml`, `res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml` |
| No INTERNET permission in release builds (debug only, for live reload)               | `android/app/src/main/AndroidManifest.xml`, `android/app/src/debug/AndroidManifest.xml`                     |
| Cleartext traffic and mixed content disallowed; WebView debugging off                | `AndroidManifest.xml`, `capacitor.config.ts`                                                                |
| Production Content-Security-Policy, self-only, inline script allowed by SHA-256 hash | `vite.config.ts` (`contentSecurityPolicy` plugin)                                                           |
| No source maps in production builds                                                  | `vite.config.ts`                                                                                            |
| Theme mode is the only value in localStorage (not personal or financial)             | `src/services/theme-mode.ts`                                                                                |

Phase 2 security (SQLCipher, Keystore-held key, PIN, lockout, recovery key, encrypted attachments, FLAG_SECURE, privacy cover, auto-lock) is described in [docs/SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md), including what still needs checking on a device.

## 5. Android

1. Install Android Studio (it bundles JDK 21 and the Android SDK) and set `JAVA_HOME` and `ANDROID_HOME`.
2. `npm run android:sync` builds the web app into `dist/` and copies it into `android/`.
3. `npm run android:open` opens the project in Android Studio; or `npm run android:run` runs it on a device.

Safe areas: `capacitor.config.ts` sets `SystemBars.insetsHandling: 'native'` and the page uses `viewport-fit=cover`, so the shell pads itself with `env(safe-area-inset-*)`. This still has to be checked on a real Android 15+ device.

## 6. Scripts

| Script                                                  | Does                                 |
| ------------------------------------------------------- | ------------------------------------ |
| `npm run dev`                                           | Vite dev server on port 5173         |
| `npm run build`                                         | Typecheck and production build       |
| `npm run check`                                         | Typecheck, lint, format check, tests |
| `npm run test` / `test:watch`                           | Vitest                               |
| `npm run lint` / `lint:fix`                             | ESLint                               |
| `npm run format` / `format:check`                       | Prettier                             |
| `npm run android:sync` / `android:open` / `android:run` | Capacitor Android workflow           |

## Mandatory services (MASTER_REQUIREMENTS §21)

| Required service            | Implemented by                                                                                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TransactionService          | `services/transaction-service.ts`                                                                                                                                                       |
| AccountingService           | `services/accounting-service.ts`                                                                                                                                                        |
| AccountBalanceService       | `services/account-balance-service.ts`                                                                                                                                                   |
| CreditCardService           | `services/credit-card-service.ts`                                                                                                                                                       |
| BudgetService               | `services/budget-service.ts`                                                                                                                                                            |
| InvestmentService           | `services/investment-service.ts` (stocks, funds, gold and silver, deposits, PPF/EPF), with `ipo-service.ts` and `people-service.ts`                                                     |
| LoanService                 | `services/loan-service.ts` (money you borrowed). Loans you _gave_ are investments of type `loan_given` in InvestmentService, because they are assets with the same event model.         |
| AssetService                | InvestmentService, types `physical_metal` and `other_asset`. They share InvestmentService's event model (buy, sell, withdraw) and ledger handling; a separate class would duplicate it. |
| NetWorthService             | `services/net-worth-service.ts`; dated balance sheets in `report-service.ts`                                                                                                            |
| ReportService               | `services/report-service.ts` (+ `export-service.ts`)                                                                                                                                    |
| RecurringTransactionService | `services/recurring-service.ts` (`RecurringService`)                                                                                                                                    |
| BackupService               | `services/backup-service.ts`                                                                                                                                                            |
| SecurityService             | `services/security-service.ts`                                                                                                                                                          |

Supporting services: CategoryService, PaymentMethodService, AccountService, AttachmentService, NotificationService, ReminderService.
