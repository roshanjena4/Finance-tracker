# Security architecture

Status: **implemented in Phase 2 (14 December 2026)**. All logic is covered by automated tests. The Android-native parts are listed under "Needs on-device verification", because this machine has no Android toolchain (owner's decision).

Decisions made by the product owner on 14 December 2026:
- **Key design:** a Keystore-held database key, with the PIN as a separate gate (option A below).
- **PIN:** exactly 6 digits.
- **Auto-lock:** after 30 seconds in the background.
- **Lockout:** 5 free attempts, then rising waits. It never deletes data.

## 1. What is protected, and from whom

| Threat | Protection |
| --- | --- |
| Someone copies the app's files off the phone (backup, USB, forensic image without the Keystore) | The database is SQLCipher AES-256. Its key is held under a hardware-backed Android Keystore key that cannot be exported. Attachments are AES-256-GCM. Android Auto Backup and device transfer are disabled. |
| Someone picks up the unlocked phone | 6-digit PIN, auto-lock after 30 s in the background, lock on close, manual Lock button |
| Someone guesses the PIN | Lockout waits that survive restarts and resist the clock being moved backwards. The verifier is slow (PBKDF2, 600,000 iterations) and lives inside the encrypted database. |
| Someone looks over a shoulder or at recent apps | FLAG_SECURE on the whole window (no screenshots, recordings or recent-apps preview), and a privacy cover while backgrounded |
| A malicious page or script inside the app | Production CSP: own files only; the one inline script is allowed by its SHA-256 hash. No INTERNET permission in release builds. |
| Owner forgets the PIN, or the phone loses its Keystore key | A recovery key (160 bits) that the owner writes down. It is never stored on the phone. |

**Not protected against:** a rooted or compromised phone where an attacker can run code as the app. In this design (option A), the database key is available to the app process without the PIN. Option B would have bound the key to the PIN cryptographically, at the cost of a custom native SQLCipher plugin that can't be built or tested here. The owner chose A. B remains possible later as a migration: re-key the database and move the key store.

## 2. Key hierarchy

```
Recovery key (160 bits, written down by the owner, never stored)
   │  HKDF-SHA256(salt) → AES-256-GCM
   ▼
Key escrow file  secure/key-escrow.json  (database key sealed under the recovery key)

Database key (256 bits, random; the SQLCipher passphrase as 64 hex characters)
   ├─ held by the SQLite plugin in EncryptedSharedPreferences, wrapped by an
   │  AES-256-GCM MasterKey in the Android Keystore (hardware-backed where available)
   └─ also stored inside the encrypted database (security_settings.database_key),
      so a new recovery key can be issued without the old one

Attachment key (256 bits, random)  — stored inside the encrypted database
   └─ AES-256-GCM per file, 96-bit random IV, AAD = "pfm-attachment/v1/<attachment id>"

PIN (6 digits)  — never stored
   └─ PBKDF2-SHA256, 600,000 iterations, 16-byte random salt → verifier inside the encrypted database
```

The PIN verifier is separate from the database key (MASTER_REQUIREMENTS §18). Keys are generated with `crypto.getRandomValues`. No key is hardcoded, in source or in ordinary preferences. Key material in memory is zeroed after use where the platform allows (`wipe()`).

### Why the plugin holds the key

`@capacitor-community/sqlite` opens encrypted databases only with a passphrase it stores itself (`setEncryptionSecret`); it has no API to pass a key per open. Reviewing its Android source (8.1.1) showed:
- The passphrase is kept in `EncryptedSharedPreferences` under a Keystore `MasterKey` (AES256_GCM). That meets the "Android Keystore-backed secure key storage" requirement.
- Its `encryption` mode first encrypts a new database with a **built-in default passphrase** (`"sqlite secret"`) and only then re-keys it. **The app never uses that mode.** It stores its own key first and then creates the database in `secret` mode, so the default passphrase never touches user data.
- After opening, `NativeSqlCipherDriver` checks `isDatabaseEncrypted` and refuses to continue if the file is not encrypted. Ordinary SQLite can't be used silently (MASTER_REQUIREMENTS §3).

`androidx.security:security-crypto` is deprecated upstream but still functional. If the plugin moves away from it, this document and the key store adapter must be reviewed.

## 3. Flows

**Setup (first run):**
1. Choose a PIN (the policy rejects repeated digits and straight runs), then confirm it.
2. Generate the database key and store it with the plugin, then create the database in `secret` mode and verify that it is encrypted.
3. Run the migrations, then write the PIN verifier, attachment key, database key, recovery row and audit entry in one transaction.
4. Generate the recovery key, write the escrow file, and show the key in 8 groups of 4.
5. The person ticks "written down" and types the last group back. Only then is setup complete (`recovery_configuration.confirmed_at`).

**Interrupted setup:** if the app dies after storing the key but before the database exists, or after creating the database but before saving the PIN, the next start detects this. It discards the empty database and the key, then starts setup again (tested). If it dies after saving the PIN but before the recovery key is confirmed, the next unlock issues a new recovery key, which replaces the unseen one.

**Unlock:** open the database with the stored key, check the lockout, then verify the PIN in constant time.
- Success resets the counter.
- Failure records the attempt and audits it, and starts a wait from the 5th failure: 30 s, 1 min, 5 min, 15 min, then 1 h.
- The database closes on every lock, so no data stays open in memory while locked.

**Forgotten PIN:** enter the recovery key. It opens the escrow, and the recovered key must match the plugin's stored key. Then choose a new PIN. The data is untouched.

**Key lost** (the database exists but the plugin has no key, for example after a Keystore reset): enter the recovery key. It opens the escrow, the key is stored with the plugin again, the database opens, and the key is checked against `security_settings.database_key`. The existing PIN still applies.

**Lockout and clock:** the wait is computed from `locked_until`. If the device clock is moved backwards past the last failure, the full wait restarts from now. Moving the clock forward can shorten a wait; fixing that would need a monotonic native clock. This is accepted for V1: it only affects PIN guessing on an unrooted phone, at 1-hour steps.

## 4. Platform rules

- **Android:** the encrypted platform only (`createAndroidPlatform`).
- **Browser development build:** an in-memory, unencrypted platform (`sql.js`), with a banner on every screen. The import exists only in development bundles, and the production bundle was checked: no sql.js and no WASM.
- **A production build outside Android:** refuses to start (`UnsupportedPlatformError`).
- **Release AndroidManifest:** no `INTERNET` permission, `allowBackup=false`, backup and data-extraction rules that exclude everything, cleartext traffic disallowed. WebView debugging is off in `capacitor.config.ts`.
- **Clipboard:** the recovery key is never copied to it, because other apps can read it.
- **Exports (Phase 8):** PDF, Excel and CSV files are the only plaintext that ever leaves the app. Each needs an explicit tap and a confirmation that says the file is not encrypted. Files are built on the phone (no network), written to the cache folder only long enough to hand to the Android share sheet, and that folder is cleared before every export and on every unlock. CSV text that a spreadsheet would run as a formula is neutralised.
- **Notifications and logs:** they carry no figures, names, PINs or keys. Notification text is fixed in `src/domain/reminders/notifications.ts` ("A card payment is due in 3 days."); even a reminder's own title stays inside the app. Tests check that no amount, account, merchant or reminder title reaches a notification. Audit details hold only event types and counters.

## 5. Not part of this phase

- **Backup files** (Phase 9). Each backup will carry the encrypted database, the encrypted attachments and the key escrow. Restoring on a new phone will need the recovery key. That flow is designed for in the escrow format, but not yet built.
- **Biometric unlock:** not in the requirements, so not built.

## 6. Needs on-device verification

Each item has to be confirmed on a real Android phone (Android 7 or later; ideally one on Android 15 or later):

1. The SQLCipher database is created encrypted, and `isDatabaseEncrypted` returns true. Copy the file off a debug build and confirm it is unreadable without the key.
2. The key survives app restarts, and `checkEncryptionSecret` behaves as described in section 3.
3. Interrupted-setup recovery works with the real plugin (`db.delete()` and `clearEncryptionSecret`).
4. FLAG_SECURE blanks screenshots and the recent-apps preview.
5. Auto-lock after 30 s in the background; the privacy cover appears immediately; swiping the app away locks it.
6. The Android back button closes sheets and dialogs first and exits from Home.
7. Safe areas look right with edge-to-edge layout on Android 15 and later.
8. PBKDF2 at 600,000 iterations takes about 1 second or less on a mid-range phone. If it's much slower, lower it in a new migration-safe way: the iteration count is stored per verifier.
9. Encrypted attachments write and read through `@capacitor/filesystem` in `Directory.Data`.
10. Notifications (Phase 7): turning on Allow notifications shows Android 13+'s permission prompt; scheduled notifications appear at 9:00 with generic text only, survive a reboot, and nothing appears when notifications are off or blocked. The plugin is asked for inexact alarms, so it never opens the "Alarms & reminders" settings screen.
11. Exports (Phase 8): after the warning, the share sheet opens with the file; it can be saved to Files or sent; the temporary copy in the cache folder is gone after the next export and after unlocking. PDFs show ₹ and Indian grouping correctly.
