import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Trend } from "@/components/Trend";
import { library } from "@/server/state/documents";
import { answersCited, longDate, scorecard, siteWeek } from "@/server/state/scorecard";
import { social, type PostView } from "@/server/state/social";
import { syncArtifacts } from "@/server/skills/import";

export const dynamic = "force-dynamic";

// Performance: the plan's objectives, the site's last seven days, each campaign with its
// posts and the visitors they sent, then the workstreams. Every figure has its date. The
// numbers come from site-ops' Plausible and Search Console pulls and social-ops' Buffer pull;
// campaigns are named only by the plan's own names, never by an id.

const UNIT: Record<string, string> = { O1: "visitors", O2: "impressions" };

const CAMPAIGN_STATUS: Record<string, string> = {
  live: "Running",
  planned: "Planned",
  ended: "Ended",
};

export default async function PerformancePage() {
  try {
    syncArtifacts();
  } catch {
    // The figures below fall back to the last import; a failed refresh is the operator's to see.
  }
  const card = scorecard();
  const plan = library().find((d) =>
    /operating plan|marketing plan|campaign plan/i.test(d.title),
  );

  if (!card) {
    return (
      <div className="space-y-section-sm">
        <h1 className="text-h2">Performance</h1>
        <div className="panel-empty p-6 text-small text-neutral-600">
          No plan has been agreed yet. Ask Campaigns in #hq on Slack
          to draw one up with you.
        </div>
      </div>
    );
  }
  const goal = new Map(card.objectives.map((o) => [o.id, o.name]));
  const site = siteWeek();
  const answers = answersCited();
  const posts = social();
  const byCampaign = new Map((posts?.groups ?? []).map((g) => [g.campaign, g.posts]));
  const planned = new Set(card.campaigns.map((c) => c.id));
  const loose = (posts?.groups ?? [])
    .filter((g) => !planned.has(g.campaign))
    .flatMap((g) => g.posts);

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <h1 className="text-h2">Performance</h1>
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
        <h2 className="micro-label">The website, last seven days</h2>
        {!site ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No visitor figures yet. They start the day after the site begins
            counting visits, which is planned for launch.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            <article className="panel space-y-2 p-5">
              <h3 className="text-h4">Visitors</h3>
              <div className="stat">{site.visitors}</div>
              {site.engaged !== undefined && (
                <div className="text-small">
                  {site.engaged} read a second page or stayed a minute
                </div>
              )}
              <div className="text-small">
                {site.search
                  ? `${site.search.impressions} search impressions, ${site.search.clicks} clicks`
                  : "No search figures yet"}
              </div>
              <div className="font-mono-data text-micro text-neutral-600">
                The 7 days to {longDate(site.date)}
              </div>
            </article>
            <RankedList title="Where they came from" rows={site.sources} />
            <RankedList title="Where they landed" rows={site.pages} />
          </div>
        )}
        {answers && (
          <p className="text-small">
            <span className="text-neutral-600">AI answers that cite the site: </span>
            {answers.pct}% of {answers.rows} answers in the last three checks
            <span className="font-mono-data text-micro text-neutral-600">
              {" "}· measured {longDate(answers.date)}
            </span>
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="micro-label">Campaigns</h2>
        {card.campaigns.length === 0 ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No campaign is running. Ask Campaigns in Slack to plan one for an
            objective.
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
                      <span className="text-neutral-600">Play: </span>
                      {c.play}
                      <span className="text-neutral-600"> · </span>
                    </>
                  )}
                  {c.owner && (
                    <>
                      <span className="text-neutral-600">Who: </span>
                      {c.owner}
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
                {c.stop && (
                  <p className="text-small text-neutral-600">{c.stop}</p>
                )}
                {site?.campaigns.has(c.id) && (
                  <div className="text-small">
                    <span className="text-neutral-600">
                      Visitors from its posts, last seven days:{" "}
                    </span>
                    {site.campaigns.get(c.id)}
                  </div>
                )}
                <PostTable posts={byCampaign.get(c.id) ?? []} />
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="micro-label">Posts</h2>
        {!posts ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No post results yet. They appear once posts go out through Buffer
            and the daily pull reads them.
          </div>
        ) : (
          <div className="panel space-y-2 p-5">
            <p className="text-small text-neutral-600">
              Results as of {longDate(posts.date)}.{" "}
              {posts.waiting > 0 &&
                `${posts.waiting} more waiting in Buffer to go out. `}
              Posts made straight in LinkedIn or X, outside Buffer, are not
              counted here.
            </p>
            {loose.length > 0 && (
              <>
                <h3 className="text-h4">Outside a planned campaign</h3>
                <PostTable posts={loose} />
              </>
            )}
          </div>
        )}
      </section>

      {card.workstreams.length > 0 && (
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
      )}

      <p className="font-mono-data text-micro text-neutral-600">
        Plan as of {longDate(card.date)}. Site and post figures refresh each day.
      </p>
    </div>
  );
}

function RankedList({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; visitors: number }[];
}) {
  return (
    <article className="panel space-y-2 p-5">
      <h3 className="text-h4">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-small text-neutral-600">None yet.</p>
      ) : (
        <ul className="space-y-1 text-small">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-3">
              <span className="truncate">{r.label}</span>
              <span className="font-mono-data">{r.visitors}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

const fmt = (n?: number) => (n === undefined ? "–" : String(n));

function PostTable({ posts }: { posts: PostView[] }) {
  if (posts.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-neutral-600">
          <tr>
            <th className="py-1 pr-3 font-normal">Post</th>
            <th className="py-1 pr-3 text-right font-normal">Seen</th>
            <th className="py-1 pr-3 text-right font-normal">Reactions</th>
            <th className="py-1 pr-3 text-right font-normal">Comments</th>
            <th className="py-1 pr-3 text-right font-normal">Shares</th>
            <th className="py-1 text-right font-normal">Clicks</th>
          </tr>
        </thead>
        <tbody>
          {posts.map((p, i) => {
            const label = `${p.channel}, ${p.sentAt ? longDate(p.sentAt) : "date unknown"}`;
            return (
              <tr key={i} className="border-t border-neutral-200">
                <td className="py-1 pr-3">
                  {p.link ? (
                    <a
                      className="underline hover:text-primary"
                      href={p.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {label}
                    </a>
                  ) : (
                    label
                  )}
                </td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.impressions)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.reactions)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.comments)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.reposts)}</td>
                <td className="py-1 text-right font-mono-data">{fmt(p.clicks)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
