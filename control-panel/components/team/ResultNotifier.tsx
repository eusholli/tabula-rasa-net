"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import type { ThreadSummary } from "@/server/state/web";
import { notifyEnabled, notifySupported, onNotifyChange } from "./notify";

/**
 * A browser notification when the team finishes work in a conversation the viewer started, on
 * whichever panel page is open. It reads only the conversation list the Team page already reads and
 * writes nothing. A conversation counts as answered when the area at work on it stops: the runtime
 * clears `working` when a run ends. It is the page that notifies, so nothing comes once every panel
 * tab is closed.
 */

const json = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
};

function ready(): boolean {
  return notifySupported() && Notification.permission === "granted" && notifyEnabled();
}

export function ResultNotifier() {
  const router = useRouter();
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(ready());
    read();
    return onNotifyChange(read);
  }, []);

  const { data: me } = useSWR<{ email: string | null }>(on ? "/api/team/me" : null, json, { revalidateOnFocus: false });
  const who = me?.email ?? null;
  const { data } = useSWR<{ threads: ThreadSummary[] }>(on && who ? "/api/team/threads" : null, json, {
    refreshInterval: 5000,
    // A background tab must keep looking, or the answer is seen only on return, when it is no news.
    refreshWhenHidden: true,
    revalidateOnFocus: true,
  });

  // What each conversation was doing at the last look; empty until the first, which only records.
  const last = useRef<Map<string, string | undefined> | null>(null);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  useEffect(() => {
    if (!on) last.current = null;
  }, [on]);

  useEffect(() => {
    if (!data || !who) return;
    const before = last.current;
    last.current = new Map(data.threads.map((t) => [t.id, t.working]));
    if (!before || !ready()) return;
    for (const t of data.threads) {
      if (!before.get(t.id) || t.working) continue;
      if (t.startedBy.toLowerCase() !== who.toLowerCase()) continue;
      // Already looking at it: the page shows the answer as it lands. A tab behind another app's
      // window still reads "visible", so focus decides whether the person is looking.
      if (document.visibilityState === "visible" && document.hasFocus() && path.current === `/team/${t.id}`) continue;
      const area = t.with ?? "The team";
      try {
        const n = new Notification(t.waiting > 0 ? `${area} is waiting for an approver` : `${area} has an answer`, { body: t.title, tag: t.id });
        n.onclick = () => {
          window.focus();
          router.push(`/team/${t.id}`);
          n.close();
        };
      } catch {
        // Some browsers (Android Chrome) show notifications only through a service worker.
      }
    }
  }, [data, who, router]);

  return null;
}
