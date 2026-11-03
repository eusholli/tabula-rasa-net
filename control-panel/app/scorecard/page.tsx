import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Trend } from "@/components/Trend";
import { library } from "@/server/state/documents";
import { longDate, scorecard } from "@/server/state/scorecard";
import { syncArtifacts } from "@/server/skills/import";

export const dynamic = "force-dynamic";

// The plan's objectives and where each stands, then the workstreams that move them.
// Every figure has its date; an objective whose target is set later says when.

const UNIT: Record<string, string> = { O1: "visitors", O2: "impressions" };

const CAMPAIGN_STATUS: Record<string, string> = {
  live: "Running",
  planned: "Planned",
  ended: "Ended",
};

export default async function ScorecardPage() {
  try {
    syncArtifacts();
  } catch {
    // The figures below fall back to the last import; a failed refresh is the operator's to see.
  }
  const card = scorecard();
  const plan = library().find((d) =>
    /operating plan|marketing plan/i.test(d.title),
  );

  if (!card) {
    return (
      <div className="space-y-section-sm">
        <h1 className="text-h2">Scorecard</h1>
        <div className="panel-empty p-6 text-small text-neutral-600">
          No plan has been agreed yet. Ask the Head of Marketing in #hq on Slack
          to draw one up with you.
        </div>
      </div>
    );
  }
  const goal = new Map(card.objectives.map((o) => [o.id, o.name]));

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <h1 className="text-h2">Scorecard</h1>
        <p className="mt-1 text-small text-neutral-600">
          The marketing plan you agreed on {longDate(card.plan.approved)},
          running to {longDate(card.plan.horizon)}.
          {card.plan.nextReview
            ? ` Next review: ${longDate(card.plan.nextReview)}.`
            : ""}{" "}
          {plan ? (
            <Link
              className="underline hover:text-primary"
              href={`/documents#${encodeURIComponent(plan.id)}`}
            >
              Read the plan
            </Link>
          ) : null}
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="micro-label">What we are aiming for</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {card.objectives.map((o) => (
            <article key={o.id} className="panel space-y-3 p-5">
              <h3 className="text-h4">{o.name}</h3>
              <p className="text-small text-neutral-600">{o.measure}</p>
              {o.now ? (
                <div>
                  <div className="stat">{o.now.value}</div>
                  {o.now.covers && (
                    <div className="font-mono-data text-micro text-neutral-600">
                      {o.now.covers}
                    </div>
                  )}
                  {o.now.extra && (
                    <div className="mt-1 text-small">{o.now.extra}</div>
                  )}
                </div>
              ) : (
                <div className="text-small text-neutral-600">
                  Not measured yet.
                </div>
              )}
              {o.trend.length > 0 && (
                <Trend points={o.trend} unit={UNIT[o.id] ?? "a week"} />
              )}
              {o.manualNote && <p className="text-small">{o.manualNote}</p>}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
                <dt className="text-neutral-600">Started from</dt>
                <dd>{o.baseline}</dd>
                <dt className="text-neutral-600">Aim</dt>
                <dd>{o.target}</dd>
                <dt className="text-neutral-600">By</dt>
                <dd>{longDate(o.by)}</dd>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="micro-label">Campaigns</h2>
        {card.campaigns.length === 0 ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No campaign is running. Ask Campaigns in Slack to plan one from a
            strategy.
          </div>
        ) : (
          <div className="space-y-3">
            {card.campaigns.map((c) => (
              <article key={c.id} className="panel space-y-2 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-h4">{c.name}</h3>
                  <span
                    className={`flag ${c.status === "live" ? "flag-ok" : "flag-none"}`}
                  >
                    {CAMPAIGN_STATUS[c.status] ?? c.status}
                  </span>
                </div>
                <div className="text-small">
                  {c.play && (
                    <>
                      <span className="text-neutral-600">Strategy: </span>
                      {c.play}
                      <span className="text-neutral-600"> · </span>
                    </>
                  )}
                  <span className="text-neutral-600">
                    From {longDate(c.from)} to {longDate(c.to)}
                  </span>
                </div>
                {(c.serves ?? []).length > 0 && (
                  <div className="text-small">
                    <span className="text-neutral-600">Moves: </span>
                    {(c.serves ?? [])
                      .map((id) => goal.get(id))
                      .filter(Boolean)
                      .join("; ")}
                  </div>
                )}
                {c.result && <p className="text-small">{c.result}</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="micro-label">The work that moves them</h2>
        <div className="space-y-3">
          {card.workstreams.map((w) => (
            <article key={w.id} className="panel space-y-2 p-5">
              <h3 className="text-h4">{w.name}</h3>
              <div className="text-small">
                <span className="text-neutral-600">Who: </span>
                {w.owner}
                <span className="text-neutral-600">
                  {" "}
                  · From {longDate(w.from)} to {longDate(w.to)}
                </span>
              </div>
              {w.serves.length > 0 && (
                <div className="text-small">
                  <span className="text-neutral-600">Moves: </span>
                  {w.serves
                    .map((id) => goal.get(id))
                    .filter(Boolean)
                    .join("; ")}
                </div>
              )}
              <p className="text-small text-neutral-600">{w.stop}</p>
            </article>
          ))}
        </div>
      </section>

      <p className="font-mono-data text-micro text-neutral-600">
        Scorecard as of {longDate(card.date)}. Site figures refresh each week.
      </p>
    </div>
  );
}
