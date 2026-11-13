# Buildesk Sales Hub — Android (Capacitor)

The **web app is unchanged** for browser users. Android wraps the same React/Vite build in Capacitor. Express API stays on your server; the APK never embeds WAHA/n8n secrets.

See also: [`ANDROID_CHECKLIST.md`](./ANDROID_CHECKLIST.md).

---

## Prerequisites

| Tool | Notes |
| ---- | ----- |
| **Node.js 20+** (22/24 OK) | Match CI/local |
| **JDK 17+** | Android Gradle |
| **Android Studio** | Hedgehog+ recommended; install Android SDK + Platform Tools |
| **Android SDK** | API 24+; set `ANDROID_HOME` / `ANDROID_SDK_ROOT` |
| Optional emulator or USB device with USB debugging |

---

## One-time Capacitor Android project

```bash
npm install
npm run build:android
npx cap add android
npx cap sync android
npx cap open android
```

If `android/` already exists:

```bash
npm run android:sync
npm run android:open
```

---

## API configuration (critical)

| Context | `VITE_API_BASE_URL` |
| ------- | ------------------- |
| Browser `npm run dev` | `http://localhost:4000` (or empty + Vite `/api` proxy) |
| Hosted SPA (nginx same-origin) | empty `""` |
| **Android APK / AAB** | **Absolute HTTPS**, e.g. `https://api.buildesk.ae` — **never `localhost`** |

Build Android web assets:

```bash
# PowerShell
$env:VITE_API_BASE_URL="https://api.buildesk.ae"
$env:VITE_APP_VERSION="1.0.0"
npm run build:android
npx cap sync android
```

Defaults live in `.env.android`. Override with `.env.android.local` (gitignored) or shell env.

Realtime WebSocket uses the same API host (`wss://…/ws`) via `realtimeWsUrl()` in `src/lib/api.ts`.

---

## NPM scripts

| Script | Purpose |
| ------ | ------- |
| `npm run build` | Normal web production build → `dist/` |
| `npm run build:android` | Vite build `--mode android` (uses `.env.android`) |
| `npm run android:sync` | `build:android` + `cap sync android` |
| `npm run android:open` | Sync then open Android Studio |
| `npm run android:run` | Sync then `cap run android` |
| `npm run capgo:upload:staging` | Upload OTA bundle to Capgo `staging` |
| `npm run capgo:upload:production` | Upload OTA bundle to Capgo `production` |

Web and Android workflows stay separate: keep using `npm run dev` / `npm run build` for the website.

---

## Debug APK

```bash
npm run android:sync
npx cap open android
```

In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

Or CLI (from `android/`):

```bash
cd android
./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Windows: `gradlew.bat assembleDebug`.

---

## Signed release APK / AAB

1. Create a keystore **locally** (do not commit):

```bash
keytool -genkey -v -keystore buildesk-release.keystore -alias buildesk -keyalg RSA -keysize 2048 -validity 10000
```

2. Create **untracked** `android/key.properties`:

```properties
storePassword=***
keyPassword=***
keyAlias=buildesk
storeFile=../path/to/buildesk-release.keystore
```

3. Wire signing in `android/app/build.gradle` (Android Studio “Generate Signed Bundle” wizard also works).

4. Build:

```bash
cd android
./gradlew bundleRelease
# or assembleRelease
```

Outputs under `android/app/build/outputs/`.

---

## Mobile UX (additive)

- **Bottom nav** (phones): Home, Customers, Proposals, Deals, More (opens sidebar for Delivery/Payments/Automation/Admin).
- **Safe areas** for status/nav bars; keyboard-friendly 16px inputs on small screens.
- **Android back**: closes dialog/sheet → closes drawer → in-app back → exit only on Dashboard `/`.
- Desktop sidebar layout at `lg+` is unchanged.

---

## Auth & security (current model)

- Session = `authUserId` in **`localStorage`** (and optional Remember-me email/password in `localStorage`).
- API calls are **not** bearer-token authenticated; server RBAC still applies where endpoints check actors, but this is **not** a hardened mobile vault.
- **Do not** put WAHA keys, n8n keys, or signing passwords in the APK.
- Capgo updates are checksum-verified OTA of the **web bundle only**.

A future secure-token migration needs a backend session/JWT design first; this Android pass does not invent one.

---

## Frontend live updates (Capgo)

Provider: **[@capgo/capacitor-updater](https://github.com/Cap-go/capacitor-updater)** + [Capgo Cloud](https://capgo.app/docs/live-updates/) (commercial SaaS — account required).

### What OTA can update

HTML/JS/CSS/assets in `dist/` (UI, workflows, most bugfixes).

### What requires a new APK

- New/removed Capacitor native plugins
- Android permissions / `AndroidManifest` / Gradle / app ID
- Capgo plugin itself first install
- Native signing / Play Store binary

### Setup

1. Create Capgo account → create app → copy App ID.
2. Set `CAPGO_APP_ID` (and `CAPGO_CHANNEL=production|staging`) when building/syncing `capacitor.config.ts`.
3. Ship a store/internal binary that already includes `@capgo/capacitor-updater` and calls `notifyAppReady()` (`NativeAppBootstrap`).
4. Upload bundles:

```bash
npm run build:android
npx @capgo/cli@latest login   # once
npm run capgo:upload:staging
# after QA:
npm run capgo:upload:production
```

5. In-app: account menu → **Check for updates** (shows web-bundle version). Failed updates roll back when `notifyAppReady` is not confirmed (Capgo).

Channels: keep **`staging`** and **`production`** separate. Do not use an unrestricted remote `server.url` as a substitute for Capgo.

If Capgo is not configured yet, the Android app still runs on the bundled `dist/`; Check for updates explains the missing account.

---

## Connectivity

- REST uses `VITE_API_BASE_URL`.
- WebSocket uses `wss://<api-host>/ws`.
- Transient offline: existing Query retries / toasts; no full-screen block.

---

## PDF / external links

- Proposal PDFs still generate in-WebView (jsPDF). Users can share/download via the browser WebView download path.
- `mailto:` / `https://wa.me/` links open with Android intents through the WebView.

---

## Verify

```bash
npm run build          # web still works
npm run build:android  # native web assets
npm run lint           # if configured
npx cap sync android   # when android/ present
```
