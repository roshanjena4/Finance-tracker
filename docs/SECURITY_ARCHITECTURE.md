# Security architecture

Status: **implemented in Phase 2 (14 December 2026)**. All logic is covered by automated tests. The Android-native parts are listed under "Needs on-device verification", because this machine has no Android toolchain (owner's decision).

Decisions made by the product owner on 14 December 2026:
- **Key design:** a Keystore-held database key, with the PIN as a separate gate (option A below).
- **PIN:** exactly 6 digits.
- **Auto-lock:** after 30 seconds in the background.
- **Lockout:** 5 free attempts, then rising waits. It never deletes data.

## Owner decisions that change MASTER_REQUIREMENTS §18 (December 2026)

- **Notifications show full details.** Titles and bodies name the card, entry or reminder and the amount (for example "SBI Gold bill due today — ₹12,000.00 to pay today."), on the in-app Notifications screen and in Android's notification shade. This replaces "No sensitive financial data in notifications". Consequence: anyone who sees the lock screen can read them. Android's own setting (Settings › Notifications › "Sensitive notifications" / lock-screen content) can still hide them on the lock screen.
- **No manual lock button.** The app still locks after 30 s in the background and when it is closed. This replaces "Manual lock button".

## 1. What is protected, and from whom

| Threat | Protection |
| --- | --- |
| Someone copies the app's files off the phone (backup, USB, forensic image without the Keystore) | The database is SQLCipher AES-256. Its key is held under a hardware-backed Android Keystore key that cannot be exported. Attachments are AES-256-GCM. Android Auto Backup and device transfer are disabled. |
| Someone picks up the unlocked phone | 6-digit PIN, auto-lock after 30 s in the background, lock on close. (The manual Lock button was removed at the owner's request, December 2026.) |
| Someone guesses the PIN | Lockout waits that survive restarts and resist the clock being moved backwards. The verifier is slow (PBKDF2, 600,000 iterations) and lives inside the encrypted database. |
| Someone looks over a shoulder or at recent apps | FLAG_SECURE on the whole window (no screenshots, recordings or recent-apps preview), and a privacy cover while backgrounded. **Testing phase:** debug (debuggable) builds leave FLAG_SECURE off so screens can be captured for bug reports; a release build is never debuggable, so it always has FLAG_SECURE (`MainActivity.java`) |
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
  - The plugin tests a file by opening it with no password. A brand-new database is a 0-byte file until its first write, and an empty file passes that test, so on a new database the driver first writes the header page (`PRAGMA user_version` set to its current value), then checks. Found on the first device test, December 2026.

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
- The attempt is counted before the slow PIN check (Phase 10 review), so killing the app during the check cannot skip it. Success resets the counter; Change PIN works the same way.
- Failure is audited, and a wait starts from the 5th failure: 30 s, 1 min, 5 min, 15 min, then 1 h.
- The database closes on every lock and stays closed on the lock screen: the start-up check reads the lockout state and closes it again (fixed in Phase 10; it used to stay open).
- Going to the background starts a 30-second timer that locks the app even if the person never returns; if Android pauses the timer, the check on return still locks it.
- Locking also clears any export left in the temporary folder.
- The key escrow is written to a temporary file first and then over the old one; reading prefers the newer copy, so an interrupted write never leaves the recovery key without an escrow.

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

## 5. Backups (Phase 9)

Decisions of 14 December 2026: the recovery key unlocks backups on another phone; a restore replaces all data in one step after an automatic safety copy. **Changed December 2026 (owner's request):** a backup is saved with Android's own "Save as" screen (Storage Access Framework, `ACTION_CREATE_DOCUMENT`, the app's `DocumentSavePlugin`), not the share sheet. The person picks the folder or provider; the app needs no storage permission and only ever touches the one document created; the system picker never overwrites silently; a failed copy deletes the half-written document. The temporary copy in the cache folder is removed straight after. Exports (PDF, Excel, CSV) still use the share sheet.

**File format 1** (`.pfmbackup`): a `PFM-BACKUP` line, a JSON header line, then the sealed body.
- The header holds no financial data: format and schema versions, creation time, a random 32-byte salt, and the key escrow (the database key sealed under the recovery key, already encrypted).
- Body = AES-256-GCM(gzip(JSON)) under HKDF-SHA256(database key, salt, "pfm-backup/v1"). The magic line and header are the associated data, so editing either fails authentication. The JSON also carries a SHA-256 of its contents, checked after opening.
- Contents: every data table and every attachment's contents. Left out, because they belong to the phone: `schema_migrations`, `security_settings` (PIN verifier, keys), `recovery_configuration`, `audit_logs`, `backup_history`.

**Which key opens a backup:**
- On the phone that made it (or any phone with the same database key), the backup opens straight away.
- Elsewhere, the person enters the recovery key. It opens the backup's escrow, giving the database key it was made with. After a new recovery key is issued, older backups still need the key that was in use when they were made.
- The recovery key is never stored; it is parsed, used and wiped.

**Restore guarantees:**
- Checked before anything changes: format, schema version (a newer one is refused), authentication, digest.
- A safety copy of the current data is written to private storage (encrypted the same way) and listed in the history. "Undo the last restore" restores it.
- All tables are replaced in one transaction. The ledger's protective triggers are dropped and recreated from their stored SQL inside it; tables are emptied in foreign-key order; foreign keys are checked at commit. Before commit the ledger is verified (every posted entry has at least two lines and balances, the book sums to zero, required system accounts exist) along with `foreign_key_check` and `quick_check`. Any failure rolls everything back, triggers included.
- Attachments are re-sealed under this phone's attachment key with new file names. They are deleted if the restore fails; the old files are deleted only after it commits.
- This phone's PIN, recovery key, audit log and history are never replaced.
- Backups from an older schema are restored column by column, then verified. A newer schema is refused.
- **Biometric unlock:** not in the requirements, so not built.

## 6. Needs on-device verification

Each item has to be confirmed on a real Android phone (Android 7 or later; ideally one on Android 15 or later):

1. The SQLCipher database is created encrypted, and `isDatabaseEncrypted` returns true. Copy the file off a debug build and confirm it is unreadable without the key.
2. The key survives app restarts, and `checkEncryptionSecret` behaves as described in section 3.
3. Interrupted-setup recovery works with the real plugin (`db.delete()` and `clearEncryptionSecret`).
4. FLAG_SECURE blanks screenshots and the recent-apps preview. Check this on the **release** build: debug builds deliberately allow screenshots during testing.
5. Auto-lock after 30 s in the background; the privacy cover appears immediately; swiping the app away locks it.
6. The Android back button closes sheets and dialogs first and exits from Home.
7. Safe areas look right with edge-to-edge layout on Android 15 and later.
8. PBKDF2 at 600,000 iterations takes about 1 second or less on a mid-range phone. If it's much slower, lower it in a new migration-safe way: the iteration count is stored per verifier.
9. Encrypted attachments write and read through `@capacitor/filesystem` in `Directory.Data`.
10. Notifications (Phase 7; full text since December 2026): turning on Allow notifications shows Android 13+'s permission prompt; scheduled notifications appear at 9:00 with the item's name and amount, a tap opens its screen after the PIN, survive a reboot, and nothing appears when notifications are off or blocked. The plugin is asked for inexact alarms, so it never opens the "Alarms & reminders" settings screen.
11. Exports (Phase 8): after the warning, the share sheet opens with the file; it can be saved to Files or sent; the temporary copy in the cache folder is gone after the next export and after unlocking. PDFs show ₹ and Indian grouping correctly.
12. Backups (Phase 9, Save-as since December 2026): a backup saved to Downloads, a phone folder, Google Drive and a USB drive through Android's Save screen, with the right confirmation message; backing out saves nothing; picking the file back with the system file picker (the WebView's file chooser); a restore on a second phone using the recovery key; and timing for a backup with many photo attachments (everything is held in memory while the file is made).
13. Release permissions (Phase 10): run `aapt dump permissions app-release.apk` (or check the merged manifest in Android Studio). It must not list INTERNET or SCHEDULE_EXACT_ALARM (removed with `tools:node="remove"`; reminders use inexact alarms). The FileProvider exposes only `cache/exports/`.
