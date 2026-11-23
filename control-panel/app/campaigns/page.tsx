import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { askHref } from "@/lib/ask";
import { library } from "@/server/state/documents";
import { nextPiece } from "@/server/state/home";
import { longDate, scorecard, stopState, counted, stopWords, today } from "@/server/state/scorecard";

export const dynamic = "force-dynamic";

// Campaigns: the plan and each campaign bundle in research/<slug>/campaigns/<id>/campaign.md, in
// the plan's own words, each linking to its own page, where its pieces, posts and results are.
// Displayed here, never edited: a change is a request to Campaigns on the Team page, and the plan
// changes only in a campaigns session.

const STATUS: Record<string, string> = { live: "Running", planned: "Planned", ended: "Ended" };

export default function CampaignsPage() {
  const card = scorecard();
  const plan = library().find((d) => /campaign plan|operating plan|marketing plan/i.test(d.title));
  const goal = new Map((card?.objectives ?? []).map((o) => [o.id, o.name]));
  const campaigns = card?.campaigns ?? [];
  const now = today();

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <h1 className="text-h2">Campaigns</h1>
        <p className="mt-1 text-small text-neutral-600">
          {card?.plan.approved
            ? `The campaign plan you agreed on ${longDate(card.plan.approved)}, running to ${longDate(card.plan.horizon)}.`
            : "No campaign plan has been agreed yet. Ask Campaigns on the Team page to draw one up with you."}{" "}
          {plan && (
            <Link className="underline hover:text-primary" href={`/documents#${encodeURIComponent(plan.id)}`}>
              Read the plan
            </Link>
          )}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-small">
          <Link
            className="underline hover:text-primary"
            href={askHref("Campaigns: I want to propose a new campaign. ")}
          >
            Propose a new campaign
          </Link>
          <Link
            className="underline hover:text-primary"
            href={askHref("Campaigns: I want to change the campaign plan. ")}
          >
            Change the plan
          </Link>
          <Link className="underline hover:text-primary" href="/campaigns/outbound">
            Outbound, from signal to deal
          </Link>
        </p>
      </div>

      {campaigns.length === 0 ? (
        <div className="panel-empty p-6 text-small text-neutral-600">
          No campaign yet. Each one Campaigns plans with you shows here.
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => {
            const stop = stopWords(stopState(c, now), counted(c));
            const next = c.status === "ended" ? undefined : nextPiece(c, now);
            const moves = (c.serves ?? []).map((id) => goal.get(id)).filter(Boolean);
            return (
              <article key={c.id} className="panel space-y-2 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-h4">
                    <Link className="hover:text-primary" href={`/campaigns/${c.id}`}>
                      {c.name}
                    </Link>
                  </h2>
                  <span className={`flag ${c.status === "live" ? "flag-ok" : "flag-none"}`}>
                    {STATUS[c.status] ?? c.status}
                  </span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
                  {c.owner && (
                    <>
                      <dt className="text-neutral-600">Who</dt>
                      <dd>{c.owner}</dd>
                    </>
                  )}
                  <dt className="text-neutral-600">When</dt>
                  <dd>
                    {longDate(c.from)} to {longDate(c.to)}
                  </dd>
                  {moves.length > 0 && (
                    <>
                      <dt className="text-neutral-600">Moves</dt>
                      <dd>{moves.join("; ")}</dd>
                    </>
                  )}
                  {c.status !== "ended" && (
                    <>
                      <dt className="text-neutral-600">Next</dt>
                      <dd>
                        {next
                          ? `${next.piece}${/^\d{4}-\d{2}-\d{2}$/.test(next.date) ? `, ${longDate(next.date)}` : ""}`
                          : "No piece planned yet"}
                      </dd>
                    </>
                  )}
                </dl>
                {stop && <p className="text-small">{stop}</p>}
                <Link className="text-small underline hover:text-primary" href={`/campaigns/${c.id}`}>
                  Open the campaign
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
