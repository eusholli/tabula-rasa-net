"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { CatalogueModel } from "@/server/state/harness";

// The Strands model picker: a button that opens a list with its own search box at the top, so the
// search filters the list it sits in (the WAI-ARIA combobox pattern with a listbox popup). A native
// <select> cannot hold a text box, which is why this is not one.

// Every word of the search must appear in the slug or the name, so "deepseek flash" finds them all.
function matches(models: CatalogueModel[], query: string): CatalogueModel[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return models;
  return models.filter((m) => words.every((w) => `${m.id} ${m.name}`.toLowerCase().includes(w)));
}

export function ModelPicker({
  models,
  value,
  onChange,
  disabled,
  label,
  renderLabel,
}: {
  models: CatalogueModel[];
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
  label: string;
  renderLabel: (m: CatalogueModel) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  const shown = matches(models, query);
  const chosen = models.find((m) => m.id === value);

  const close = (refocus: boolean) => {
    setOpen(false);
    setQuery("");
    if (refocus) button.current?.focus();
  };

  // Each open starts on the full list with the chosen model active and in view.
  const openList = () => {
    if (disabled) return;
    setQuery("");
    setActive(Math.max(0, models.findIndex((m) => m.id === value)));
    setOpen(true);
  };

  const pick = (m: CatalogueModel | undefined) => {
    if (m) onChange(m.id);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, query]);

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openList();
    }
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const last = shown.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => Math.min(last, a + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => Math.max(0, a - 1));
        break;
      case "Home":
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setActive(0);
        }
        break;
      case "End":
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setActive(Math.max(0, last));
        }
        break;
      case "Enter":
        e.preventDefault();
        pick(shown[active]);
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  return (
    <div className="model-picker" ref={wrap}>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${chosen ? chosen.id : value || "none"}`}
        disabled={disabled}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onButtonKey}
        className="flex max-w-full items-center gap-2 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 text-left font-mono-data text-micro disabled:opacity-50"
      >
        <span className="truncate">{chosen ? renderLabel(chosen) : value || "No model"}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div className="model-menu">
          <div className="flex items-center gap-2 border-b-2 border-neutral-100 p-2">
            <input
              ref={input}
              type="search"
              role="combobox"
              aria-label={`Find a ${label.toLowerCase()}`}
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={shown.length ? optionId(active) : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKey}
              placeholder="Find: deepseek, qwen, flash…"
              className="min-w-0 flex-1 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 font-mono-data text-micro"
            />
            <span className="shrink-0 font-mono-data text-micro text-neutral-600" aria-live="polite">
              {shown.length} of {models.length}
            </span>
          </div>
          <ul ref={list} id={listId} role="listbox" aria-label={label} className="model-menu-list">
            {shown.length === 0 ? (
              <li className="px-3 py-2 text-micro text-neutral-600">No model matches.</li>
            ) : (
              shown.map((m, i) => (
                <li
                  key={m.id}
                  id={optionId(i)}
                  data-index={i}
                  role="option"
                  aria-selected={m.id === value}
                  onPointerMove={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(m)}
                  className={`cursor-pointer px-3 py-1.5 font-mono-data text-micro ${i === active ? "bg-neutral-100" : ""} ${
                    m.id === value ? "text-primary" : ""
                  }`}
                >
                  {renderLabel(m)}
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
