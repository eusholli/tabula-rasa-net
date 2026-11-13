"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import type { ThreadSummary } from "@/server/state/web";
import { notifyEnabled, notifySupported, onNotifyChange } from "./notify";

/**
 * A browser notification when the team finishes work in a conversation the viewer started, on
 * whichever panel page is open. It reads only the conversation list the Team page already reads and
 * writes nothing. A conversation counts as answered when its `answeredAt` moves: the runtime stamps it
 * when a run ends. A stamp survives a slow poll, so a run that starts and ends between two looks, or
 * while Chrome slows a hidden tab to one look a minute, still notifies at the next look. It is the
 * page that notifies, so nothing comes once every panel tab is closed.
 */

const json = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
};

// The answer last opened in each conversation, kept per browser for the Dock badge. Storage can be
// missing or refuse; then the badge counts from this page load.
type Seen = Record<string, string>;
const SEEN = "team-seen";
let memSeen: Seen | null = null;
function readSeen(): Seen | null {
  try {
    const raw = window.localStorage.getItem(SEEN);
    return raw ? (JSON.parse(raw) as Seen) : memSeen;
  } catch {
    return memSeen;
  }
}
function writeSeen(s: Seen): void {
  memSeen = s;
  try {
    window.localStorage.setItem(SEEN, JSON.stringify(s));
  } catch {
    // Kept in memory instead.
  }
}

function ready(): boolean {
  return notifySupported() && Notification.permission === "granted" && notifyEnabled();
}

export function ResultNotifier() {
  const router = useRouter();
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  // The panel installed as an app: its Dock icon carries the count of unread answers, so it looks
  // even with notifications off.
  const [app, setApp] = useState(false);
  useEffect(() => {
    const read = () => setOn(ready());
    read();
    const mq = window.matchMedia("(display-mode: standalone)");
    const standalone = () => setApp(mq.matches && "setAppBadge" in navigator);
    standalone();
    mq.addEventListener("change", standalone);
    const off = onNotifyChange(read);
    return () => {
      off();
      mq.removeEventListener("change", standalone);
    };
  }, []);
  const look = on || app;

  const { data: me } = useSWR<{ email: string | null }>(look ? "/api/team/me" : null, json, { revalidateOnFocus: false });
  const who = me?.email ?? null;
  const { data } = useSWR<{ threads: ThreadSummary[] }>(look && who ? "/api/team/threads" : null, json, {
    refreshInterval: 5000,
    // A background tab must keep looking, or the answer is seen only on return, when it is no news.
    refreshWhenHidden: true,
    revalidateOnFocus: true,
  });

  // What each conversation looked like at the last look; null until the first, which only records.
  const last = useRef<Map<string, { working?: string; answeredAt?: string }> | null>(null);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  useEffect(() => {
    if (!on) last.current = null;
  }, [on]);
  // Coming back to the window reads the conversation on screen, so the badge recounts then too.
  const [back, setBack] = useState(0);
  useEffect(() => {
    const bump = () => setBack((n) => n + 1);
    window.addEventListener("focus", bump);
    document.addEventListener("visibilitychange", bump);
    return () => {
      window.removeEventListener("focus", bump);
      document.removeEventListener("visibilitychange", bump);
    };
  }, []);

  // The Dock badge: conversations you started whose latest answer you have not opened here.
  useEffect(() => {
    if (!app || !data || !who) return;
    const mine = data.threads.filter((t) => t.startedBy.toLowerCase() === who.toLowerCase() && t.answeredAt);
    const seen = readSeen();
    // The first look only records, so the badge counts what arrives from now on, not the history.
    const first = !seen;
    const next: Seen = { ...(seen ?? {}) };
    for (const t of mine) {
      // Read only when the person is in that conversation: a window behind another app still reads
      // "visible", and sending a message lands on the conversation, so focus decides.
      const looking = document.visibilityState === "visible" && document.hasFocus() && path.current === `/team/${t.id}`;
      if (first || looking) next[t.id] = t.answeredAt!;
    }
    writeSeen(next);
    const unread = mine.filter((t) => t.answeredAt! > (next[t.id] ?? "")).length;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => {});
  }, [app, data, who, pathname, back]);

  useEffect(() => {
    if (!data || !who || !on) return;
    const before = last.current;
    last.current = new Map(data.threads.map((t) => [t.id, { working: t.working, answeredAt: t.answeredAt }]));
    if (!before || !ready()) return;
    for (const t of data.threads) {
      if (t.startedBy.toLowerCase() !== who.toLowerCase()) continue;
      const was = before.get(t.id);
      // A new stamp, or a conversation started since the last look that already has one. A runtime
      // from before the stamp only clears `working`, so that edge still counts.
      const answered = t.answeredAt ? t.answeredAt !== was?.answeredAt : !!was?.working && !t.working;
      if (!answered) continue;
      // Already looking at it: the page shows the answer as it lands. A tab behind another app's
      // window still reads "visible", so focus decides whether the person is looking.
      if (document.visibilityState === "visible" && document.hasFocus() && path.current === `/team/${t.id}`) continue;
      const area = t.with ?? "The team";
      try {
        // renotify: a second answer in the same conversation alerts again instead of replacing the
        // first notification in silence.
        const n = new Notification(t.waiting > 0 ? `${area} is waiting for an approver` : `${area} has an answer`, { body: t.title, tag: t.id, renotify: true } as NotificationOptions);
        n.onclick = () => {
          window.focus();
          router.push(`/team/${t.id}`);
          n.close();
        };
      } catch (e) {
        // Some browsers (Android Chrome) show notifications only through a service worker.
        console.warn("Answer notification failed", e);
      }
    }
  }, [data, who, on, router]);

  return null;
}
