# Android (Capacitor) implementation checklist

Additive work only — the existing Vite web app and Express API stay intact.

## Findings (inspection)

- Auth stores `authUserId` in `localStorage`; optional “Remember me” also stores email/password in `localStorage` (`useAppStore`). Server login is `POST /api/auth/login`, but the SPA primarily validates against `/api/users` client-side. **No JWT/session cookie for API calls.** Do not rewrite auth in this pass; document the limitation.
- API base: `VITE_API_BASE_URL` (`src/lib/api.ts`). Empty production same-origin works for hosted SPA; **APK must ship an absolute HTTPS API URL** (never `localhost`).
- WebSocket: `useRealtimeSync` currently uses `window.location.host` → must use API host on native.
- Layout already has `MobileShellHeader` + drawer sidebar; **no bottom nav / Android back / Capgo yet**.
- PDF via jsPDF in-browser; share/download need safe mobile handling (blob URLs still work in WebView).

## Checklist

- [x] Capacitor core/CLI/Android + App/StatusBar/Keyboard/Haptics plugins
- [x] `capacitor.config.ts`, npm Android scripts, `.gitignore` for signing artifacts
- [x] Production vs development API/WS configuration for native
- [x] Mobile bottom navigation (RBAC) + safe-area CSS
- [x] Android hardware back: close overlay → in-app history → exit at root
- [x] Capgo `@capgo/capacitor-updater` wired with channels + in-app Check for updates (account required for publish)
- [x] `ANDROID.md` + README Android section
- [x] `npx cap add android` + sync (platform folder generated)
- [ ] Debug APK / signed AAB when Android Studio/SDK + keystore available locally

## Explicit non-goals (this pass)

- Replacing Zustand auth with secure token vault without a backend session model
- Embedding WAHA/n8n secrets in the APK
- Rewriting desktop tables page-by-page into exclusive mobile UIs (shared responsive CSS + shell instead)
