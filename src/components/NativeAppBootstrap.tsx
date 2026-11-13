import { useEffect } from "react";
import { StatusBar, Style } from "@capacitor/status-bar";
import { notifyLiveUpdateReady } from "@/lib/liveUpdates";
import { isNativePlatform } from "@/lib/platform";

/**
 * Capacitor-only bootstrap: status bar + Capgo notifyAppReady.
 * No-ops on web so the SPA is unchanged in the browser.
 */
export function NativeAppBootstrap() {
  useEffect(() => {
    if (!isNativePlatform()) return;

    void (async () => {
      try {
        await StatusBar.setStyle({ style: Style.Light });
        await StatusBar.setBackgroundColor({ color: "#f4f7fb" });
      } catch {
        /* plugin optional until `cap sync` */
      }
      await notifyLiveUpdateReady();
    })();
  }, []);

  return null;
}
