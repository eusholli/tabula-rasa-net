"use client";

import { useRef, useState } from "react";

/**
 * The input. Grows with the message, sends on Enter, keeps a newline on Shift+Enter, and takes one
 * file to send with the words. A message that fails to send is put back rather than lost.
 */

type Props = {
  disabled: boolean;
  placeholder: string;
  onSend: (text: string, file: File | null) => Promise<void>;
  /** Words to start the box with, such as a console button's request. Never sent until Send. */
  initial?: string;
  /** A narrow box, as in Home's side column: smaller type, the buttons under the words. */
  compact?: boolean;
};

export function Composer({ disabled, placeholder, onSend, initial, compact }: Props) {
  const [text, setText] = useState(initial ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  function resize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }

  async function submit() {
    const value = text.trim();
    if ((!value && !file) || disabled || busy) return;
    const sending = file;
    setText("");
    setFile(null);
    setError(null);
    setBusy(true);
    requestAnimationFrame(resize);
    try {
      await onSend(value, sending);
    } catch (err) {
      setText(value);
      setFile(sending);
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (pick.current) pick.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      {error ? <p className="text-small text-secondary">{error}</p> : null}
      {file ? (
        <p className="flex items-center gap-2 text-small text-neutral-600">
          <span>Attached: {file.name}</span>
          <button type="button" onClick={() => setFile(null)} className="underline hover:text-primary">
            Remove
          </button>
        </p>
      ) : null}
      <div className={compact ? "flex flex-wrap items-end justify-end gap-2" : "flex items-end gap-3"}>
        <textarea
          ref={ref}
          rows={compact ? 3 : 2}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Message"
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          className={`${compact ? "w-full basis-full px-3 py-2 text-small" : "flex-1 px-4 py-3 text-body"} resize-none rounded-md border-2 border-neutral-300 bg-panel text-ink outline-none placeholder:text-neutral-400 focus:border-primary disabled:bg-neutral-100`}
        />
        <input ref={pick} type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button
          type="button"
          onClick={() => pick.current?.click()}
          disabled={disabled || busy}
          className={`${compact ? "px-3 py-1" : "px-4 py-3"} rounded-md border-2 border-neutral-300 text-small text-neutral-600 transition-colors hover:border-primary hover:text-primary disabled:opacity-50`}
        >
          Attach
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={disabled || busy || (text.trim().length === 0 && !file)}
          className={`${compact ? "px-4 py-1" : "px-5 py-3"} rounded-md border-2 border-primary bg-primary text-small text-panel transition-opacity hover:opacity-90 disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-600`}
        >
          {busy ? "Sending" : "Send"}
        </button>
      </div>
    </div>
  );
}

/** Posts one message to the team; resolves with the conversation it went to. */
export async function sendMessage(text: string, file: File | null, thread?: string): Promise<{ id: string; thread: string }> {
  const body = new FormData();
  body.set("text", text);
  if (thread) body.set("thread", thread);
  if (file) body.set("file", file);
  const res = await fetch("/api/team/messages", { method: "POST", body });
  const out = (await res.json().catch(() => ({}))) as { id?: string; thread?: string; error?: string };
  if (!res.ok || !out.thread) throw new Error(out.error ?? "The message did not send. Try again.");
  return out as { id: string; thread: string };
}
