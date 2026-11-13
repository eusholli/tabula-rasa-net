"use client";

import { useEffect, useState } from "react";
import { notifyEnabled, notifySupported, onNotifyChange, setNotifyEnabled } from "./notify";

type State = "unsupported" | "off" | "on" | "blocked";

function current(): State {
  if (!notifySupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && notifyEnabled() ? "on" : "off";
}

const button =
  "rounded-md border-2 border-neutral-300 px-3 py-1 text-small transition-colors hover:border-primary hover:text-primary";

/**
 * The opt-in for a browser notification when the team answers in a conversation you started. It
 * comes while any panel tab is open, in front or behind; the browser asks permission the first time.
 */
export function NotifyToggle() {
  // Unknown until the browser is asked, so the server render and the first client render agree.
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    const read = () => setState(current());
    read();
    return onNotifyChange(read);
  }, []);

  async function turnOn() {
    const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (p === "granted") setNotifyEnabled(true);
    setState(current());
  }

  if (!state || state === "unsupported") return null;
  if (state === "blocked")
    return (
      <p className="text-small text-neutral-600">
        This browser blocks notifications from the panel. Allow them in the browser&apos;s site settings to be told when the team answers.
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-3 text-small text-neutral-600">
      {state === "on" ? (
        <>
          <span>You will get a notification when the team answers in a conversation you started, while a panel tab is open.</span>
          <button type="button" className={button} onClick={() => setNotifyEnabled(false)}>
            Turn off
          </button>
        </>
      ) : (
        <button type="button" className={button} onClick={() => void turnOn()}>
          Tell me when an answer is ready
        </button>
      )}
    </div>
  );
}
