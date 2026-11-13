import { Capacitor } from "@capacitor/core";

/** True inside a Capacitor native shell (Android/iOS), false in browser. */
export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): string {
  try {
    return Capacitor.getPlatform();
  } catch {
    return "web";
  }
}

/** Web-bundle version shown in About / Check for updates. */
export function webBundleVersion(): string {
  return String(import.meta.env.VITE_APP_VERSION || "1.0.0");
}
