import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { isNativePlatform, webBundleVersion } from "@/lib/platform";

export type LiveUpdateStatus = {
  supported: boolean;
  currentVersion: string;
  message: string;
  updated?: boolean;
};

/**
 * Capgo live updates (https://capgo.app/docs/live-updates/).
 * Requires a Capgo account, app ID in capacitor.config, and a store/binary that includes this plugin.
 * Capgo is a commercial SaaS — see ANDROID.md for account/channel setup.
 */
export async function notifyLiveUpdateReady(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Web stub / plugin not linked yet — ignore.
  }
}

export async function getInstalledBundleInfo(): Promise<{ version: string; native: boolean }> {
  if (!isNativePlatform()) {
    return { version: webBundleVersion(), native: false };
  }
  try {
    const cur = await CapacitorUpdater.current();
    const version = cur?.bundle?.version || webBundleVersion();
    return { version, native: true };
  } catch {
    return { version: webBundleVersion(), native: true };
  }
}

/**
 * Manual check: download latest channel bundle if available, then apply on next resume/restart.
 * Does not interrupt an in-flight form — caller should only invoke from Settings/About.
 */
export async function checkForLiveUpdate(): Promise<LiveUpdateStatus> {
  const currentVersion = webBundleVersion();
  if (!isNativePlatform()) {
    return {
      supported: false,
      currentVersion,
      message: "Live updates apply inside the Android app (Capgo), not in the browser.",
    };
  }

  try {
    const latest = await CapacitorUpdater.getLatest();
    if (!latest?.url) {
      return {
        supported: true,
        currentVersion,
        message: "No update is available on this channel right now.",
      };
    }
    if (latest.version && latest.version === currentVersion) {
      return {
        supported: true,
        currentVersion,
        message: `Already on ${currentVersion}.`,
      };
    }

    const bundle = await CapacitorUpdater.download({
      url: latest.url,
      version: latest.version || `ota-${Date.now()}`,
    });
    await CapacitorUpdater.next({ id: bundle.id });
    return {
      supported: true,
      currentVersion: latest.version || currentVersion,
      updated: true,
      message: `Update ${latest.version || ""} downloaded. It applies the next time you fully reopen the app.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      supported: true,
      currentVersion,
      message:
        msg.includes("appId") || msg.includes("not found") || msg.toLowerCase().includes("unauthorized")
          ? "Capgo is not configured yet. Add CAPGO_APP_ID / account credentials (see ANDROID.md)."
          : `Update check failed: ${msg}`,
    };
  }
}
