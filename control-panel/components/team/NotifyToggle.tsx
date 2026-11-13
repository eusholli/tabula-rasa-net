"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { notifyEnabled, notifySupported, onNotifyChange, setNotifyEnabled } from "./notify";

type State = "unsupported" | "off" | "on" | "blocked";

function current(): State {
  if (!notifySupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && notifyEnabled() ? "on" : "off";
}

const json = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
};

const base = "rounded-md border-2 px-3 py-1 text-small transition-colors";

const TITLE: Record<"on" | "off" | "blocked", string> = {
  on: "You get a browser notification when the team answers in a conversation you started, while a panel tab is open. Click to turn off.",
  off: "Click to get a browser notification when the team answers in a conversation you started.",
  blocked: "This browser blocks notifications from the panel. Allow them in the browser's site settings to be told when the team answers.",
};

/**
 * The header's switch for a browser notification when the team answers in a conversation you
 * started, on every page. The notification comes while any panel tab is open, in front or behind;
 * the browser asks permission the first time. Shown only to a viewer the panel knows, since only
 * they can start a conversation.
 */
export function NotifyToggle() {
  // Unknown until the browser is asked, so the server render and the first client render agree.
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    const read = () => setState(current());
    read();
    return onNotifyChange(read);
  }, []);
  const { data: me } = useSWR<{ email: string | null }>("/api/team/me", json, { revalidateOnFocus: false });

  async function turnOn() {
    const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (p === "granted") setNotifyEnabled(true);
    setState(current());
  }

  if (!state || state === "unsupported" || !me?.email) return null;
  if (state === "blocked")
    return (
      <button type="button" disabled title={TITLE.blocked} className={`${base} cursor-not-allowed border-neutral-300 text-neutral-600`}>
        Notifications blocked
      </button>
    );
  const on = state === "on";
  const toggle = (
    <button
      type="button"
      aria-pressed={on}
      title={TITLE[state]}
      onClick={() => (on ? setNotifyEnabled(false) : void turnOn())}
      className={`${base} ${on ? "border-primary text-primary" : "border-neutral-300 text-neutral-600"} hover:border-primary hover:text-primary`}
    >
      {on ? "Notifications on" : "Notifications off"}
    </button>
  );
  if (!on) return toggle;
  return (
    <span className="flex items-center gap-2">
      {toggle}
      <button type="button" title={TEST_TITLE} onClick={sendTest} className={`${base} border-neutral-300 text-neutral-600 hover:border-primary hover:text-primary`}>
        Test
      </button>
    </span>
  );
}

// The browser reports a notification as shown even when the computer hides it, so the page cannot
// tell; the title says where to look when the test shows nothing.
const TEST_TITLE =
  "Shows a notification now. If none appears, your computer is hiding the browser's notifications: on a Mac, allow Google Chrome in System Settings > Notifications, and turn off Focus.";

function sendTest() {
  try {
    new Notification("Notifications work", { body: "You will see one like this when the team answers.", tag: "team-notify-test", renotify: true } as NotificationOptions);
  } catch (e) {
    console.warn("Test notification failed", e);
  }
}
