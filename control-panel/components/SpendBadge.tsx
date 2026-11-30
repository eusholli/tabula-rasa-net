"use client";

import { useEffect, useId, useRef, useState } from "react";
import useSWR from "swr";
import type { Spend } from "@/server/state/spend";

// The header's spending badge, on every page and for every user. It names who pays for new work
// (the subscription, OpenRouter or Anthropic), shows OpenRouter's own figure for the key against the
// limit set there, and says plainly when work that needs extra spending will wait. Each key's limit
// at its provider holds the company's spending over time; the runtime holds the per-task cap and each
// person's daily budget, which the BudgetChip beside this badge shows. The runtime
// writes enums and figures (control-panel/team/credit.ts); every word here is fixed copy, the names
// of who pays included (PAYER). Times are formatted in the viewer's own zone, so a server on UTC
// never prints the wrong day.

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

/** Who pays, in the badge's own words: the one place a provider is named (rule 10). */
const PAYER: Record<Spend["paying"], string> = {
  subscription: "Subscription",
  openrouter: "OpenRouter",
  anthropic: "Anthropic",
  none: "",
};

/** The paid key new work past the allowance bills, or null when none can. */
function paidName(s: Spend): string | null {
  if (s.route === "none") return null;
  return s.route === "openrouter" ? PAYER.openrouter : PAYER.anthropic;
}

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
  if (s.paying === "subscription") {
    const paid = paidName(s);
    return { look: "ok", label: `On ${PAYER.subscription}`, note: paid ? `${paid} on standby` : "plan allowance only" };
  }
  if (s.state === "fallback") {
    return {
      look: "watch",
      label: `On ${PAYER.anthropic}`,
      figure: "(backup)",
      note: `${periodName} OpenRouter credit used up${p ? ` · resets ${when(p.resetsAt)}` : ""}`,
    };
  }
  const name = PAYER[s.paying] || "Extra spending";
  if (p && p.limit !== null) {
    const fill = p.limit > 0 ? p.spent / p.limit : 1;
    if (s.state === "low") {
      return { look: "watch", label: `On ${name} · running low`, figure: `${usd(Math.max(0, p.limit - p.spent))} left of ${usd(p.limit)}`, fill, note: `resets ${when(p.resetsAt)}` };
    }
    return { look: "ok", label: `On ${name}`, figure: `${usd(p.spent)} of ${usd(p.limit)}`, fill, note: `resets ${when(p.resetsAt)}` };
  }
  if (p) return { look: "ok", label: `On ${name}`, figure: `${usd(p.spent)} ${PERIOD[p.interval ?? "weekly"]?.this.toLowerCase() ?? "so far"}`, note: "no limit set on the key" };
  return { look: "ok", label: `On ${name}`, note: `each task up to ${usd(s.perRunCap)}` };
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
  const paid = paidName(s);
  const usingNow = s.inUse;
  let now: string;
  if (s.state === "stopped") {
    const why =
      s.stoppedReason === "backup"
        ? "OpenRouter's credit and the Anthropic key's limit are both used up."
        : s.route === "direct"
          ? "The Anthropic key's limit is used up."
          : `OpenRouter's credit for ${periodLower} is used up.`;
    const until = s.stoppedReason === "period" && s.route !== "direct" ? `waits until ${whenLong(s.resumesAt)}` : `tries again ${whenLong(s.resumesAt)}`;
    now = `${why} Work that needs extra spending ${until}. Work within the plan's allowance carries on.`;
  } else if (usingNow) {
    const by = paid ? `, billed to ${paid}${s.state === "fallback" ? " as backup" : ""}` : "";
    now = s.planBackAt
      ? `Using extra spending now${by}. The plan's allowance is back about ${when(s.planBackAt)}.`
      : `Using extra spending now${by}, for work past the plan's allowance.`;
  } else if (s.planBackAt && paid) {
    now = `The plan's allowance is used up until about ${when(s.planBackAt)}, so new work bills ${paid}.`;
  } else if (s.subscription) {
    now = paid ? `Working on the subscription's allowance, so ${paid} is on standby.` : "Working on the subscription's allowance.";
  } else {
    now = paid ? `New work bills ${paid}.` : "No key can pay for new work.";
  }

  return (
    <>
      <p className="spend-now">
        {usingNow && s.state !== "stopped" ? <span className="spend-dot" aria-hidden="true" /> : null}
        {now}
      </p>
      <dl className="spend-rows">
        {p ? (
          <Row term={`OpenRouter, ${periodLower}`}>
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
        {paid ? (
          <Row term="Each task">
            <span className="spend-figure">up to {usd(s.perRunCap)}</span>
          </Row>
        ) : null}
        {s.fallback.available ? (
          <Row term="Backup">
            {s.fallback.active ? (
              <span className="spend-figure">On: Anthropic pays until OpenRouter resets</span>
            ) : (
              <span className="spend-sub">Anthropic takes over if OpenRouter&apos;s credit for {periodLower} runs out</span>
            )}
          </Row>
        ) : null}
        {s.strandsActive ? (
          <Row term="Research runs">
            <span className="spend-sub">Run on Strands and bill OpenRouter. If its credit runs out, they move to Claude Code.</span>
          </Row>
        ) : null}
        {s.state !== "stopped" && paid ? (
          <Row term="If it runs out">
            <span className="spend-sub">
              {s.fallback.available && !s.fallback.active
                ? "Anthropic takes over. If its limit runs out too, work that needs extra spending waits for the reset. Work within the plan's allowance carries on."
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

  // Nothing set up to pay: no badge at all, rather than a figure that means nothing.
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
