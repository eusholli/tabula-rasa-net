import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { library } from "@/server/state/documents";
import { longDate, scorecard } from "@/server/state/scorecard";

export const dynamic = "force-dynamic";

// Campaigns: the plan and each campaign bundle in research/<slug>/campaigns/<id>/campaign.md, in
// the plan's own words: what it is, who runs it, where, when, what it moves and the result that
// would stop it. The numbers each campaign earns are on Performance; the outbound loop is one
// click down. Displayed here, never edited: the plan changes only in a campaigns session.

const STATUS: Record<string, string> = { live: "Running", planned: "Planned", ended: "Ended" };

export default function CampaignsPage() {
  const card = scorecard();
  const plan = library().find((d) => /campaign plan|operating plan|marketing plan/i.test(d.title));
  const goal = new Map((card?.objectives ?? []).map((o) => [o.id, o.name]));
  const campaigns = card?.campaigns ?? [];

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <h1 className="text-h2">Campaigns</h1>
        <p className="mt-1 text-small text-neutral-600">
          {card?.plan.approved
            ? `The campaign plan you agreed on ${longDate(card.plan.approved)}, running to ${longDate(card.plan.horizon)}.`
            : "No campaign plan has been agreed yet. Ask Campaigns on the Team page or in #hq to draw one up with you."}{" "}
          {plan && (
            <Link className="underline hover:text-primary" href={`/documents#${encodeURIComponent(plan.id)}`}>
              Read the plan
            </Link>
          )}
        </p>
        <p className="mt-2 text-small">
          <Link className="underline hover:text-primary" href="/performance">
            How each one is doing
          </Link>
          <span className="text-neutral-600"> · </span>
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
          {campaigns.map((c) => (
            <article key={c.id} className="panel space-y-2 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-h4">{c.name}</h2>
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
                {c.channels && (
                  <>
                    <dt className="text-neutral-600">Where</dt>
                    <dd>{c.channels.join("; ")}</dd>
                  </>
                )}
                {(c.serves ?? []).some((id) => goal.has(id)) && (
                  <>
                    <dt className="text-neutral-600">Moves</dt>
                    <dd>
                      {(c.serves ?? [])
                        .map((id) => goal.get(id))
                        .filter(Boolean)
                        .join("; ")}
                    </dd>
                  </>
                )}
                {c.stop && (
                  <>
                    <dt className="text-neutral-600">Stops if</dt>
                    <dd>{c.stop}</dd>
                  </>
                )}
              </dl>
              {c.result && <p className="text-small">{c.result}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
