"use client";

import { useEffect, useRef } from "react";
import { ApprovalCard } from "./ApprovalCard";
import { AssistantText } from "./AssistantText";
import { ToolCard } from "./ToolCard";
import type { Turn } from "./state";
import { skillName } from "../../team/reader";

/**
 * The conversation. Sticks to the bottom while new content arrives, but stops
 * fighting the client the moment they scroll up to read something.
 */

type Props = {
  turns: Turn[];
  onRespond: (requestId: string, approved: boolean) => Promise<void>;
  /** The operator sees each step's command and raw result; the CEO sees the sentence. */
  operator?: boolean;
};

function capital(s: string): string {
  return s.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase());
}

export function Transcript({ turns, onRespond, operator = false }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Track whether the client is reading history rather than watching the run.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (stick.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  return (
    <div ref={scrollerRef} className="flex-1 overflow-y-auto">
      <div className="space-y-4 pb-6">
        {turns.map((turn) => {
          switch (turn.kind) {
            case "user":
              return (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-md border-2 border-neutral-300 bg-panel px-4 py-3">
                    <p className="whitespace-pre-wrap text-body text-ink">{turn.text}</p>
                  </div>
                </div>
              );

            case "text":
              return (
                <div key={turn.id} className="max-w-[85%]">
                  <AssistantText text={turn.text} />
                  {turn.streaming && turn.text.length === 0 ? (
                    <p className="micro-label">Thinking</p>
                  ) : null}
                </div>
              );

            case "tool":
              return <ToolCard key={turn.id} turn={turn} operator={operator} />;

            case "approval":
              return <ApprovalCard key={turn.id} turn={turn} onRespond={onRespond} />;

            // Shown rather than swallowed: a client who watches the console
            // change the subject deserves to know it hit a wall, and which one.
            case "refused":
              return (
                <div
                  key={turn.id}
                  className="max-w-[85%] rounded-md border-2 border-dashed border-neutral-300 px-4 py-3"
                >
                  <p className="micro-label mb-1">Not allowed here: {turn.toolName}</p>
                  <p className="text-small text-neutral-600">{turn.reason}</p>
                </div>
              );

            case "skill":
              return (
                <div key={turn.id} className="flex items-center gap-3 py-1">
                  <span className="h-[2px] flex-1 bg-neutral-300" />
                  <span className="micro-label">{capital(skillName(turn.skill))}</span>
                  <span className="h-[2px] flex-1 bg-neutral-300" />
                </div>
              );

            default:
              return null;
          }
        })}
        <div ref={endRef} />
      </div>
    </div>
  );
}
