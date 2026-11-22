import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InlineMd } from "@/components/InlineMd";
import { agoLabel, whenLabel } from "@/lib/when";
import { scorecard } from "@/server/state/scorecard";
import {
  areas,
  plain,
  suggestions,
  waiting,
  words,
  type WaitingItem,
} from "@/server/state/team";

export const dynamic = "force-dynamic";

// Home: what waits on the user, how the plan is going, and one tile per area of the team.
// Everything here was written by the team in plain words; nothing is computed from code names.

const KIND: Record<WaitingItem["kind"], string> = {
  approval: "Needs your decision",
  question: "A question for you",
  unsaved: "Not saved yet",
};

export default function Home() {
  const wait = waiting();
  const team = areas();
  const inbox = suggestions();
  const card = scorecard();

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

      {card && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-h3">The plan</h2>
            <Link
              href="/performance"
              className="text-small underline hover:text-primary"
            >
              All figures
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {card.objectives.map((o) => (
              <Link
                key={o.id}
                href="/performance"
                className="panel block space-y-2 p-4 transition-colors hover:border-primary"
              >
                <div className="text-small">{o.name}</div>
                <div className="text-h4">
                  {o.now?.value ?? "Not measured yet"}
                </div>
                {o.now?.covers && (
                  <div className="font-mono-data text-micro text-neutral-600">
                    {o.now.covers}
                  </div>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-h3">The team</h2>
        {team.length === 0 ? (
          <div className="panel-empty p-6 text-small text-neutral-600">
            The team has not reported in yet. Its areas appear here once it is
            running.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {team.map((a) => {
              const s = a.status;
              const next = a.jobs[0];
              return (
                <div
                  key={a.slug}
                  className="panel relative space-y-2 p-5 transition-colors hover:border-primary"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-h4">
                      {/* The heading's link covers the tile; the count's link sits above it. */}
                      <Link href={`/areas/${a.slug}`} className="after:absolute after:inset-0">
                        {a.name}
                      </Link>
                    </h3>
                    {s?.running && (
                      <span className="flag flag-met">Working now</span>
                    )}
                  </div>
                  <p className="text-small text-neutral-600">{a.about}</p>
                  {s?.running ? (
                    <p className="text-small">On: {s.running.what}</p>
                  ) : s?.report ? (
                    <p className="text-small">
                      {words(s.report.headline)}{" "}
                      <span className="text-neutral-600">
                        ({agoLabel(s.report.at)})
                      </span>
                    </p>
                  ) : (
                    <p className="text-small text-neutral-600">
                      No report yet.
                    </p>
                  )}
                  {next && (
                    <p className="font-mono-data text-micro text-neutral-600">
                      Next: {next.title}, {whenLabel(next.next)}
                    </p>
                  )}
                  {(inbox[a.agent]?.length ?? 0) > 0 && (
                    <Link
                      href={`/areas/${a.slug}#suggested`}
                      className="relative z-10 inline-block text-small underline hover:text-primary"
                    >
                      {inbox[a.agent].length} suggested
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
