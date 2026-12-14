# Personal Finance Manager

An offline personal finance app for Android. All data stays on the phone in encrypted storage; there is no server, no cloud sync and no bank connection.

Status: **Phase 2 (database and security foundation) complete; on-device verification pending.** Encrypted database, 6-digit PIN with lockout, recovery key, encrypted attachments, auto-lock and privacy cover are built and tested. Financial features are not built yet: each tab says so plainly.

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

| Document                                                       | What it holds                               |
| -------------------------------------------------------------- | ------------------------------------------- |
| [docs/MASTER_REQUIREMENTS.md](docs/MASTER_REQUIREMENTS.md)     | The authoritative requirements              |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)             | The database structure (Phase 2 onwards)    |
| [docs/UI_DESIGN_GUIDELINES.md](docs/UI_DESIGN_GUIDELINES.md)   | The approved design system                  |
| [docs/design/foundation.html](docs/design/foundation.html)     | A living specimen of the design system      |
| [docs/SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md) | Encryption, keys, PIN, recovery and threats |
| [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)                       | Stack, structure, conventions and decisions |
| [CLAUDE.md](CLAUDE.md)                                         | Working rules for Claude Code               |
