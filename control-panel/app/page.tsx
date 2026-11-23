import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InlineMd } from "@/components/InlineMd";
import { askHref } from "@/lib/ask";
import { agoLabel } from "@/lib/when";
import { comingUp, offTarget, opportunities, stopsDue } from "@/server/state/home";
import { longDate, counted, stopWords } from "@/server/state/scorecard";
import { plain, waiting, type WaitingItem } from "@/server/state/team";

export const dynamic = "force-dynamic";

// Home: what needs the user today. What waits on them, the campaign stop rules that fall due,
// the pieces coming up, the radar's open opportunities and the targets that are off. Each item
// links to where it is acted on; the figures themselves are on Performance and each campaign's
// page. Everything here was written by the team in plain words; nothing is computed from code names.

const KIND: Record<WaitingItem["kind"], string> = {
  approval: "Needs your decision",
  question: "A question for you",
  unsaved: "Not saved yet",
};

export default function Home() {
  const wait = waiting();
  const stops = stopsDue();
  const coming = comingUp();
  const radar = opportunities();
  const open = (radar?.rows ?? []).filter((r) => !r.campaign);
  const off = offTarget();

  return (
    <div className="space-y-section-sm">
      <AutoRefresh />

      <section className="space-y-3">
        <h1 className="text-h2">Waiting on you</h1>
        {wait.length === 0 ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            Nothing right now. When the team needs a decision or an answer, it
            shows here. An approver decides in Slack.
          </div>
        ) : (
          <ul className="space-y-3">
            {wait.map((w) => (
              <li key={w.id} className="panel space-y-1 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="micro-label">{KIND[w.kind]}</span>
                  <span className="font-mono-data text-micro text-neutral-600">
                    {agoLabel(w.since)}
                  </span>
                </div>
                <p className="text-small">
                  <InlineMd text={plain(w.what)} />
                </p>
                {w.where === "panel" && w.thread ? (
                  <Link
                    href={`/team/${w.thread}`}
                    className="text-small underline hover:text-primary"
                  >
                    Answer on the Team page
                  </Link>
                ) : w.link && (
                  <a
                    href={w.link}
                    className="text-small underline hover:text-primary"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open in Slack
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Section title="Stop rules due" empty="No campaign's stop rule falls due this week.">
        {stops.map(({ campaign: c, state }) => (
          <li key={c.id} className="panel space-y-1 p-4">
            <Link href={`/campaigns/${c.id}`} className="text-h4 hover:text-primary">
              {c.name}
            </Link>
            <p className="text-small">{stopWords(state, counted(c))}</p>
            {c.stop && <p className="text-small text-neutral-600">{c.stop}</p>}
          </li>
        ))}
      </Section>

      <Section title="Coming up, next two weeks" empty="No dated piece in a running campaign for the next two weeks.">
        {coming.map(({ campaign: c, piece: p }, i) => (
          <li key={i} className="panel flex flex-wrap items-baseline justify-between gap-2 p-4 text-small">
            <span>
              {p.piece}
              <span className="text-neutral-600">
                {" "}· {p.channel} ·{" "}
                <Link href={`/campaigns/${c.id}`} className="underline hover:text-primary">
                  {c.name}
                </Link>
              </span>
            </span>
            <span className="font-mono-data text-micro text-neutral-600">
              {longDate(p.date)} · {p.status}
            </span>
          </li>
        ))}
      </Section>

      <Section
        title="New opportunities"
        empty={radar ? "Every gap the latest radar found already has a campaign." : "No market radar yet. Ask Intel on the Team page for one."}
        note={radar?.date ? `From the market radar of ${longDate(radar.date)}.` : undefined}
      >
        {open.map((r) => (
          <li key={r.rank} className="panel space-y-1 p-4">
            <p className="text-small">{r.gap}</p>
            {r.query && (
              <p className="text-small text-neutral-600">What buyers search: {r.query}</p>
            )}
            <Link
              href={askHref(`Campaigns: plan a campaign for this opportunity from the latest market radar: ${r.gap}. `)}
              className="text-small underline hover:text-primary"
            >
              Plan a campaign for this
            </Link>
          </li>
        ))}
      </Section>

      <Section title="Off target" empty="Nothing measured is off its target.">
        {off.map((o) => (
          <li key={o.key} className="panel flex flex-wrap items-baseline justify-between gap-2 p-4 text-small">
            <span>{o.label}</span>
            <span className={`flag ${o.flag === "alert" ? "flag-alert" : "flag-watch"}`}>
              {fmt(o.key, o.value, o.unit)} against {o.direction === "gte" ? "at least" : "at most"} {fmt(o.key, o.target, o.unit)}
            </span>
          </li>
        ))}
      </Section>

      <p className="text-small text-neutral-600">
        How the work is doing is on{" "}
        <Link href="/performance" className="underline hover:text-primary">Performance</Link>, and what
        each area of the team is on is on the{" "}
        <Link href="/team#areas" className="underline hover:text-primary">Team</Link> page.
      </p>
    </div>
  );
}

/** A rate as a percentage, anything else as it is. */
function fmt(key: string, v: number, unit?: string): string {
  if (!unit && /rate/.test(key)) return `${Math.round(v * 1000) / 10}%`;
  return unit ? `${v} ${unit}` : String(v);
}

function Section({
  title,
  empty,
  note,
  children,
}: {
  title: string;
  empty: string;
  note?: string;
  children: React.ReactNode[];
}) {
  return (
    <section className="space-y-3">
      <h2 className="micro-label">{title}</h2>
      {note && children.length > 0 && <p className="text-micro text-neutral-600">{note}</p>}
      {children.length === 0 ? (
        <p className="text-small text-neutral-600">{empty}</p>
      ) : (
        <ul className="space-y-3">{children}</ul>
      )}
    </section>
  );
}
