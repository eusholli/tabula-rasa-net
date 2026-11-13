// Whether this browser asked to be told when the team has an answer. Kept per browser in
// localStorage, which can be missing or refuse (a private window, blocked site data), so every read
// and write is guarded and the panel works without it. One event keeps the toggle and the notifier
// in step within a tab; the storage event does it across tabs.

const KEY = "team-notify";
export const NOTIFY_EVENT = "team-notify";

/** Whether the browser can show a notification from the page at all. */
export function notifySupported(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && "Notification" in window;
}

export function notifyEnabled(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function setNotifyEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(KEY, "on");
    else window.localStorage.removeItem(KEY);
  } catch {
    // Without storage the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event(NOTIFY_EVENT));
}

/** Calls `fn` whenever the choice or the browser's permission may have changed. */
export function onNotifyChange(fn: () => void): () => void {
  const storage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener(NOTIFY_EVENT, fn);
  window.addEventListener("storage", storage);
  window.addEventListener("focus", fn);
  window.addEventListener("pageshow", fn);
  document.addEventListener("visibilitychange", fn);
  // Permission granted or revoked in the browser's own site settings fires none of the events above.
  let status: PermissionStatus | null = null;
  let gone = false;
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((s) => {
      if (gone) return;
      status = s;
      s.addEventListener("change", fn);
    })
    .catch(() => {});
  return () => {
    gone = true;
    status?.removeEventListener("change", fn);
    window.removeEventListener(NOTIFY_EVENT, fn);
    window.removeEventListener("storage", storage);
    window.removeEventListener("focus", fn);
    window.removeEventListener("pageshow", fn);
    document.removeEventListener("visibilitychange", fn);
  };
}
