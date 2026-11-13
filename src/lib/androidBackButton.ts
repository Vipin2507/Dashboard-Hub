import { App as CapApp } from "@capacitor/app";
import { isNativePlatform } from "@/lib/platform";

type BackContext = {
  /** Close the mobile drawer if open. */
  closeSidebar?: () => boolean;
  /** Navigate back in React Router when possible. */
  goBack?: () => boolean;
  /** True when we are on the app root (`/`) after auth. */
  isRoot?: () => boolean;
};

function dismissTopOverlay(): boolean {
  // Prefer Radix dialogs/sheets/menus that are open.
  const open = document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-radix-dialog-content][data-state="open"]',
  );
  if (open) {
    const esc = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(esc);
    // Also click a visible close / cancel if Escape did not unmount immediately.
    const closer =
      document.querySelector<HTMLElement>('[data-state="open"] [data-dismiss], [data-state="open"] button[aria-label="Close"]') ||
      document.querySelector<HTMLElement>('[role="dialog"][data-state="open"] button');
    closer?.click();
    return true;
  }
  return false;
}

/**
 * Android hardware back: overlay → sidebar → in-app history → exit only on root.
 */
export function registerAndroidBackButton(ctx: BackContext): () => void {
  if (!isNativePlatform()) return () => undefined;

  let handle: { remove: () => Promise<void> } | undefined;
  void CapApp.addListener("backButton", ({ canGoBack }) => {
    if (dismissTopOverlay()) return;
    if (ctx.closeSidebar?.()) return;
    if (ctx.goBack?.()) return;
    if (canGoBack && window.history.length > 1 && !ctx.isRoot?.()) {
      window.history.back();
      return;
    }
    if (ctx.isRoot?.()) {
      void CapApp.exitApp();
      return;
    }
    window.history.back();
  }).then((h) => {
    handle = h;
  });

  return () => {
    void handle?.remove();
  };
}
