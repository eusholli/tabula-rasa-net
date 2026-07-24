"use client";

import { useEffect, useRef, useState } from "react";
import { fetcher } from "@/lib/api";
import type { RunEventRow, RunRow } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface LogLine {
  level: string;
  message: string;
}

// Live tail for one run. While the run is active this subscribes to the SSE
// stream (server polls the cross-process DB); once terminal it renders the
// stored events, plus the digest as fallback.
export function RunLog({ runId, active }: { runId: number; active: boolean }) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [status, setStatus] = useState<string>(active ? "running" : "unknown");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The parent keys this component by runId, so mount = fresh state; the SSE
    // stream replays all events from id 0, and the static branch replaces wholesale.
    if (!active) {
      let cancelled = false;
      fetcher(`/api/runs/${runId}`).then((d: { run: RunRow; events: RunEventRow[] }) => {
        if (cancelled) return;
        setStatus(d.run.status);
        setLines(d.events.map((e) => ({ level: e.level, message: e.message })));
      });
      return () => {
        cancelled = true;
      };
    }
    const es = new EventSource(`/api/events?runId=${runId}`);
    es.onmessage = (msg) => {
      const e = JSON.parse(msg.data);
      if (e.kind === "run_event") {
        setLines((prev) => [...prev.slice(-400), { level: e.level, message: e.message }]);
      } else if (e.kind === "run_status") {
        setStatus(e.status);
      } else if (e.kind === "done") {
        setStatus(e.status);
        es.close();
      }
    };
    return () => es.close();
  }, [runId, active]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines.length]);

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-950 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-gray-400">run #{runId}</span>
        <StatusBadge s={status} />
      </div>
      <div className="max-h-72 overflow-y-auto font-mono text-xs leading-5">
        {lines.length === 0 && <div className="text-gray-500">waiting for output…</div>}
        {lines.map((l, i) => (
          <div
            key={i}
            className={
              l.level === "error"
                ? "text-red-400"
                : l.level === "warn"
                  ? "text-amber-300"
                  : "text-gray-200"
            }
          >
            {l.message}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
