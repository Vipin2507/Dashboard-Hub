import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native shell config for Buildesk Sales Hub (Android via Capacitor).
 *
 * Web assets: Vite `dist/` after `npm run build` (or `build:android`).
 * Live updates: Capgo `@capgo/capacitor-updater` — set CAPGO / channel via env at sync time.
 * Capgo is a third-party SaaS (account + API key required to publish OTA bundles).
 */
const appVersion = process.env.VITE_APP_VERSION || "1.0.0";
const capgoAppId = process.env.CAPGO_APP_ID || "";
const defaultChannel = process.env.CAPGO_CHANNEL || "production";

const config: CapacitorConfig = {
  appId: "com.buildesk.saleshub",
  appName: "Buildesk Sales Hub",
  webDir: "dist",
  server: {
    // Never point a release APK at localhost. Dev live-reload can set CAP_SERVER_URL.
    androidScheme: "https",
    ...(process.env.CAP_SERVER_URL
      ? { url: process.env.CAP_SERVER_URL, cleartext: process.env.CAP_SERVER_CLEARTEXT === "true" }
      : {}),
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
    },
    CapacitorUpdater: {
      // Official Capgo modes: boolean | 'off' | 'atBackground' | …
      // Stay off until CAPGO_APP_ID is set so local APKs do not call Capgo empty-handed.
      autoUpdate:
        capgoAppId && process.env.CAPGO_AUTO_UPDATE !== "false"
          ? ((process.env.CAPGO_AUTO_UPDATE as "atBackground" | "onLaunch" | "always") || "atBackground")
          : "off",
      appId: capgoAppId || undefined,
      version: appVersion,
      defaultChannel,
      // Rollback if notifyAppReady() is not called after an update.
      appReadyTimeout: 20_000,
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#f4f7fb",
  },
};

export default config;
