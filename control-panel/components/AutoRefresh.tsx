"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// The page is rendered on the server from the team's status files; this re-renders it
// every minute and when the tab comes back into view, so it stays current without a button.
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    const onFocus = () =>
      document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [router, seconds]);
  return null;
}
