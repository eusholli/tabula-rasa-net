"use client";

import { useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

// CMO agent chat. Tool calls render as trace chips; a parked high-impact call
// renders as a pending-approval note pointing at /actions.
export function AgentChat() {
  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const [input, setInput] = useState("");
  const busy = status === "submitted" || status === "streaming";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    sendMessage({ text });
    setInput("");
  };

  return (
    <div className="flex h-[calc(100vh-10rem)] flex-col rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="text-sm text-gray-400">
            Ask the CMO agent: “How are we doing in AI search?” or “What should we do next?”
            High-impact actions it proposes will wait for your approval.
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : "text-left"}>
            <div
              className={`inline-block max-w-[85%] rounded-xl px-3 py-2 text-left text-sm ${
                m.role === "user" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-900"
              }`}
            >
              {m.parts.map((part, i) => {
                if (part.type === "text") {
                  return (
                    <div key={i} className="whitespace-pre-wrap">
                      {part.text}
                    </div>
                  );
                }
                if (part.type.startsWith("tool-")) {
                  const p = part as unknown as {
                    type: string;
                    state?: string;
                    output?: { status?: string; actionItemId?: number; error?: string };
                  };
                  const name = p.type.slice(5);
                  const pendingApproval = p.output?.status === "pending_approval";
                  return (
                    <div
                      key={i}
                      className={`my-1 rounded-lg border px-2 py-1 text-xs ${
                        pendingApproval
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-gray-300 bg-white text-gray-600"
                      }`}
                    >
                      🔧 {name} · {p.state ?? "called"}
                      {pendingApproval && (
                        <span>
                          {" "}
                          → queued as approval #{p.output?.actionItemId} (see{" "}
                          <a className="underline" href="/actions">
                            Approvals
                          </a>
                          )
                        </span>
                      )}
                      {p.output?.error && <span className="text-red-600"> · {p.output.error}</span>}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </div>
        ))}
        {busy && <div className="text-xs text-gray-400">agent is working…</div>}
        {error && <div className="text-xs text-red-600">{String(error)}</div>}
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-gray-200 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Talk to your CMO digital twin…"
          className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
