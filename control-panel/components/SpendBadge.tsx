"use client";

import { useEffect, useId, useRef, useState } from "react";
import useSWR from "swr";
import type { Spend } from "@/server/state/spend";

// The header's spending badge, on every page and for every user. It says what the team has spent
// past the plan's allowance this period, warns before that money runs out, and says plainly when
// work that needs it will wait. The runtime writes the figures (control-panel/team/credit.ts);
// every word here is fixed copy, and no word names who bills. Times are formatted in the
// viewer's own zone, so a server on UTC never prints the wrong day.

const POLL_MS = 60_000;

async function fetchSpend(url: string): Promise<{ spend: Spend | null }> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`spend ${r.status}`);
  return (await r.json()) as { spend: Spend | null };
}

function usd(n: number): string {
  if (n >= 100 || Number.isInteger(n)) return `$${Math.round(n)}`;
  return `$${n.toFixed(2)}`;
}

/** "Sun 6 pm" inside the week ahead, "15 Nov" beyond it. */
function when(iso: string | null, now = Date.now()): string {
  if (!iso) return "soon";
  const d = new Date(iso);
  const hour: Intl.DateTimeFormatOptions = d.getMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" };
  if (d.getTime() - now < 6.5 * 86_400_000) {
    const sameDay = new Date(now).toDateString() === d.toDateString();
    const t = new Intl.DateTimeFormat(undefined, hour).format(d).toLowerCase();
    return sameDay ? `today ${t}` : `${new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(d)} ${t}`;
  }
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(d);
}

/** "Sunday 15 Nov, 6 pm", for the menu, where there is room. */
function whenLong(iso: string | null): string {
  if (!iso) return "soon";
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "short" }).format(d);
  const t = new Intl.DateTimeFormat(undefined, d.getMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" }).format(d);
  return `${day}, ${t.toLowerCase()}`;
}

function clock(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso)).toLowerCase();
}

function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hour${h === 1 ? "" : "s"} ago` : `at ${clock(iso)} on ${new Date(iso).toLocaleDateString()}`;
}

const PERIOD: Record<string, { name: string; this: string }> = {
  daily: { name: "Daily", this: "Today" },
  weekly: { name: "Weekly", this: "This week" },
  monthly: { name: "Monthly", this: "This month" },
};

type Look = "ok" | "watch" | "alert" | "none";

interface View {
  look: Look;
  label: string;
  figure?: string;
  /** 0..1 for the bar, or undefined for a line of words instead. */
  fill?: number;
  note: string;
}

/** The badge's two lines for a spend file. */
function view(s: Spend): View {
  if (s.stale) return { look: "none", label: "Spending figure not current", note: `Last checked ${clock(s.asOf)}` };
  const p = s.period;
  const periodName = PERIOD[p?.interval ?? "weekly"]?.name ?? "Period";
  if (s.state === "stopped") {
    return { look: "alert", label: "Extra spending stopped", note: `Back ${when(s.resumesAt)} · plan work goes on` };
  }
  if (s.state === "fallback") {
    return {
      look: "watch",
      label: `${periodName} credit used up`,
      note: `Backup billing on · ${usd(s.fallback.spent)} of ${usd(s.fallback.cap)}`,
    };
  }
  if (p && p.limit !== null) {
    const fill = p.limit > 0 ? p.spent / p.limit : 1;
    if (s.state === "low") {
      return { look: "watch", label: "Running low", figure: `${usd(Math.max(0, p.limit - p.spent))} left of ${usd(p.limit)}`, fill, note: `resets ${when(p.resetsAt)}` };
    }
    return { look: "ok", label: "Extra spending", figure: `${usd(p.spent)} of ${usd(p.limit)}`, fill, note: `resets ${when(p.resetsAt)}` };
  }
  if (p) return { look: "ok", label: "Extra spending", figure: `${usd(p.spent)} ${PERIOD[p.interval ?? "weekly"]?.this.toLowerCase() ?? "so far"}`, note: `today ${usd(s.today.spent)} of ${usd(s.today.cap)}` };
  // No period to show: today's limit is the one that binds.
  const fill = s.today.cap > 0 ? s.today.spent / s.today.cap : 1;
  return {
    look: s.state === "low" ? "watch" : "ok",
    label: s.state === "low" ? "Running low today" : "Extra spending today",
    figure: `${usd(s.today.spent)} of ${usd(s.today.cap)}`,
    fill,
    note: `resets ${when(s.today.resetsAt)}`,
  };
}

function Bar({ fill, look }: { fill: number; look: Look }) {
  const pct = Math.max(0, Math.min(1, fill)) * 100;
  return (
    <span className={`spend-bar spend-bar-${look}`} aria-hidden="true">
      <span style={{ width: `${pct > 0 && pct < 3 ? 3 : pct}%` }} />
    </span>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="spend-row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Menu({ s }: { s: Spend }) {
  const p = s.period;
  const periodThis = PERIOD[p?.interval ?? "weekly"]?.this ?? "This period";
  const periodLower = periodThis.toLowerCase();
  const usingNow = s.inUse;
  let now: string;
  if (s.state === "stopped") {
    const why =
      s.stoppedReason === "daily"
        ? "Today's limit is used up."
        : s.stoppedReason === "backup"
          ? `${periodThis}'s credit and the backup are both used up.`
          : `${periodThis}'s credit is used up.`;
    now = `${why} Work that needs extra spending waits until ${whenLong(s.resumesAt)}. Work within the plan's allowance carries on.`;
  } else if (usingNow) {
    now = s.planBackAt
      ? `Using extra spending now. The plan's allowance is back about ${when(s.planBackAt)}.`
      : "Using extra spending now, for work past the plan's allowance.";
  } else if (s.planBackAt) {
    now = `The plan's allowance is used up until about ${when(s.planBackAt)}, so new work uses extra spending.`;
  } else {
    now = "Working on the plan's allowance, so extra spending is on standby.";
  }

  return (
    <>
      <p className="spend-now">
        {usingNow && s.state !== "stopped" ? <span className="spend-dot" aria-hidden="true" /> : null}
        {now}
      </p>
      <dl className="spend-rows">
        {p ? (
          <Row term={periodThis}>
            {p.limit !== null ? (
              <>
                <span className="spend-figure">
                  {usd(p.spent)} of {usd(p.limit)}
                </span>
                <Bar fill={p.limit > 0 ? p.spent / p.limit : 1} look={s.state === "ok" ? "ok" : "watch"} />
              </>
            ) : (
              <span className="spend-figure">{usd(p.spent)}</span>
            )}
            <span className="spend-sub">Resets {whenLong(p.resetsAt)}</span>
          </Row>
        ) : null}
        <Row term="Today">
          <span className="spend-figure">
            {usd(s.today.spent)} of the {usd(s.today.cap)} daily limit
          </span>
        </Row>
        <Row term="Each task">
          <span className="spend-figure">up to {usd(s.perRunCap)}</span>
        </Row>
        {s.fallback.available ? (
          <Row term="Backup billing">
            {s.fallback.active ? (
              <span className="spend-figure">
                On: {usd(s.fallback.spent)} of {usd(s.fallback.cap)} {periodLower}
              </span>
            ) : (
              <span className="spend-sub">
                Ready if {periodLower}&apos;s credit runs out, up to {usd(s.fallback.cap)}
              </span>
            )}
          </Row>
        ) : null}
        {s.state !== "stopped" ? (
          <Row term="If it runs out">
            <span className="spend-sub">
              {s.fallback.available && !s.fallback.active
                ? "Backup billing takes over. If that runs out too, work that needs extra spending waits for the reset. Work within the plan's allowance carries on."
                : "Work that needs extra spending waits for the reset. Work within the plan's allowance carries on."}
            </span>
          </Row>
        ) : null}
      </dl>
      <p className="spend-updated">{s.stale ? `Not current: last checked ${ago(s.asOf)}` : `Updated ${ago(s.asOf)}`}</p>
    </>
  );
}

export function SpendBadge() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Polled every minute and on the tab coming back, so the figure is current without a button.
  const { data } = useSWR("/api/spend", fetchSpend, { refreshInterval: POLL_MS, revalidateOnFocus: true, keepPreviousData: true });
  const spend = data === undefined ? undefined : data.spend;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Nothing paid is set up: no badge at all, rather than a figure that means nothing.
  if (spend === null) return null;
  if (spend === undefined) {
    return (
      <div className="spend-wrap">
        <span className="spend-badge spend-skeleton" aria-hidden="true">
          <span />
          <span />
        </span>
      </div>
    );
  }

  const v = view(spend);
  const inUse = spend.inUse && !spend.stale && spend.state !== "stopped";
  const said = [v.label, v.figure, v.note, inUse ? "in use now" : ""].filter(Boolean).join(", ");

  return (
    <div className="spend-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className={`spend-badge spend-${v.look}`}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${said}. Show spending details`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="spend-line1">
          <span className="spend-label">{v.label}</span>
          {v.figure ? <span className="spend-amount">{v.figure}</span> : null}
          {inUse ? (
            <span className="spend-inuse">
              <span className="spend-dot" aria-hidden="true" />
              in use
            </span>
          ) : null}
          <svg className="spend-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="spend-line2">
          {v.fill !== undefined ? <Bar fill={v.fill} look={v.look} /> : null}
          <span>{v.note}</span>
        </span>
      </button>
      {open ? (
        <div id={menuId} className="spend-menu" role="region" aria-label="Spending details">
          <Menu s={spend} />
        </div>
      ) : null}
    </div>
  );
}
