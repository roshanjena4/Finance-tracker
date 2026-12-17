# Building, installing and releasing

This is for whoever builds the Android app on a machine with the Android toolchain. The development machine used so far has no Android SDK by the owner's decision, so **no APK or AAB has been built or run yet**. Everything below up to step 4 has been checked there; from step 5 on, it must be done on a machine with Android Studio.

The app is **not production-ready** until every item in [On-device verification](#5-on-device-verification) passes on a real phone (MASTER_REQUIREMENTS §25: a successful build is not enough).

## 1. Requirements

| Tool           | Version                                                                |
| -------------- | ---------------------------------------------------------------------- |
| Node.js        | 22 or later                                                            |
| JDK            | 21 (bundled with current Android Studio)                               |
| Android SDK    | Platform 36 (compileSdk and targetSdk 36); minSdk is 24 (Android 7)    |
| Android Studio | Current stable (optional, but the simplest way to get the JDK and SDK) |

## 2. Get the code and check it

```bash
git clone <repository>
cd Finance
npm ci
npm run check      # typecheck, lint, formatting, all unit and integration tests
```

Every check must pass. If one fails, stop: do not release.

## 3. Build the web app and copy it into Android

```bash
npm run build      # production web build in dist/
npx cap sync android
```

`npm run android:sync` does both.

## 4. Version numbers

- `package.json` → `version` (for example `1.0.0`). It is also the version on Settings › About.
- `android/app/build.gradle` → `versionName` must match it.
- `android/app/build.gradle` → `versionCode` must go up by one for every build you distribute, or Android will refuse to install it over the previous one.

## 5. Signing key (once)

A release must be signed. Keep the key safe: **if it is lost, updates can never be installed over existing copies of the app**, and users would have to uninstall (losing their data unless they have a backup file).

```bash
keytool -genkeypair -v -keystore finance-release.jks -alias finance -keyalg RSA -keysize 4096 -validity 10000
```

Put the `.jks` file somewhere outside the repository and create `android/keystore.properties` (it is git-ignored):

```properties
storeFile=/absolute/path/to/finance-release.jks
storePassword=…
keyAlias=finance
keyPassword=…
```

Never commit the key or this file, and keep a backup copy of both somewhere safe and offline. Without `keystore.properties`, release builds come out unsigned.

## 6. Build the release

```bash
cd android
./gradlew assembleRelease   # APK: app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease     # AAB for Google Play: app/build/outputs/bundle/release/app-release.aab
```

(On Windows use `gradlew.bat`.) Code shrinking (`minifyEnabled`) is deliberately off: Capacitor finds its plugins by reflection, and shrinking rules cannot be verified without a device. Turn it on only together with a full on-device test pass.

## 7. Install on a phone

- **Directly:** `adb install -r app-release.apk` with the phone connected and USB debugging on, or copy the APK to the phone and open it (Android asks to allow installs from that source).
- **Google Play:** upload the AAB. Play App Signing will manage the distribution key; keep your upload key as described above.

Upgrading keeps all data: the database and its migrations run on first start. Uninstalling deletes everything on the phone (by design, nothing is backed up by Android), so make a backup file first.

## 8. On-device verification

Do all of these on a real phone, ideally one on Android 15 or later and one older (Android 8–10), before calling a build releasable. Details and expected results are in [SECURITY_ARCHITECTURE.md §6](docs/SECURITY_ARCHITECTURE.md).

**Security and storage**

- [ ] The database file is encrypted (copy it off a debug build; it must not open without the key).
- [ ] The key survives restarts; interrupted setup recovers; "Forgot PIN" and "key lost" recovery work.
- [ ] Screenshots, screen recording and the recent-apps preview are blank **on the release build**. (Debug builds allow screenshots on purpose during testing; see `MainActivity.java`.)
- [ ] Auto-lock after 30 s in the background; the privacy cover appears at once; swiping the app away locks it.
- [ ] PIN check takes about 1 s or less.
- [ ] Attachments are written and read from private storage.

**Behaviour**

- [ ] Airplane mode: every screen works (the app makes no network requests).
- [ ] `aapt dump permissions app-release.apk` lists neither INTERNET nor SCHEDULE_EXACT_ALARM.
- [ ] Android back closes sheets and dialogs first, then goes back, and exits from Home.
- [ ] Edge-to-edge layout and safe areas look right (Android 15+), in light and dark mode.
- [ ] Kill the app during a save, then reopen: either the save is complete or it never happened.
- [ ] Nearly full storage: adding a receipt or restoring a backup fails with a message and changes nothing.

**Features that use Android itself**

- [ ] Notifications: permission prompt, 9:00 delivery with the item's name and amount, a tap opens that item (after the PIN when locked), after a reboot too, none when switched off.
- [ ] Exports: share sheet opens; PDF shows ₹ and Indian grouping; the temporary copy is gone after the next export or unlock.
- [ ] Backups: save with the Save screen to Downloads, a phone folder, Google Drive and a USB drive (the message names the place; backing out saves nothing; an existing file is never replaced silently); pick the file back with the file picker; restore on a second phone with the recovery key; undo a restore.
- [ ] Debug APKs from GitHub Actions install over the previous one (Android says "update"), and the run summary shows the same signing certificate SHA-256 every time.
- [ ] A backup with many photo attachments completes in acceptable time on a mid-range phone.

## 9. Before each release

1. All checks in step 2 pass.
2. The on-device list in step 8 passes on the release build itself (not a debug build).
3. `versionCode` raised, `versionName` equals `package.json`.
4. Make and restore a backup across the upgrade: install the previous release, add data, make a backup, install the new release over it, confirm the data is intact, then restore the backup.
5. Record the version, date and what changed.
