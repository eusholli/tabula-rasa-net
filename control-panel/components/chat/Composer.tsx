"use client";

import { useRef, useState } from "react";

/**
 * The input. Grows with the message, sends on Enter, and keeps a newline on
 * Shift+Enter — clients writing a paragraph of strategy context should not have
 * their thought cut off by a stray Return.
 */

type Props = {
  disabled: boolean;
  placeholder: string;
  onSend: (text: string) => Promise<void>;
};

export function Composer({ disabled, placeholder, onSend }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  function resize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }

  async function submit() {
    const value = text.trim();
    if (!value || disabled) return;
    setText("");
    setError(null);
    requestAnimationFrame(resize);
    try {
      await onSend(value);
    } catch (err) {
      // Put the message back rather than losing what they typed.
      setText(value);
      setError((err as Error).message);
    }
  }

  return (
    <div className="border-t-2 border-neutral-300 bg-panel px-gutter py-4">
      <div className="mx-auto max-w-[var(--container-max)]">
        {error ? <p className="mb-2 text-small text-secondary">{error}</p> : null}
        <div className="flex items-end gap-3">
          <textarea
            ref={ref}
            rows={1}
            value={text}
            disabled={disabled}
            placeholder={placeholder}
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
            className="flex-1 resize-none rounded-md border-2 border-neutral-300 bg-panel px-4 py-3 text-body text-ink outline-none placeholder:text-neutral-400 focus:border-primary disabled:bg-neutral-100"
          />
          <button
            type="button"
            onClick={() => void submit()}
            disabled={disabled || text.trim().length === 0}
            className="rounded-md border-2 border-primary bg-primary px-5 py-3 text-small text-panel transition-opacity hover:opacity-90 disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-600"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
