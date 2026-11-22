import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InlineMd } from "@/components/InlineMd";
import { agoLabel } from "@/lib/when";
import { plain, waiting, type WaitingItem } from "@/server/state/team";

export const dynamic = "force-dynamic";

// Home: what waits on the user, and where to look next. The plan's figures are on Performance,
// the areas of the team on the Team page.
// Everything here was written by the team in plain words; nothing is computed from code names.

const KIND: Record<WaitingItem["kind"], string> = {
  approval: "Needs your decision",
  question: "A question for you",
  unsaved: "Not saved yet",
};

export default function Home() {
  const wait = waiting();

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

      <p className="text-small text-neutral-600">
        How the work is doing is on{" "}
        <Link href="/performance" className="underline hover:text-primary">Performance</Link>, and what
        each area of the team is on is on the{" "}
        <Link href="/team#areas" className="underline hover:text-primary">Team</Link> page.
      </p>
    </div>
  );
}
