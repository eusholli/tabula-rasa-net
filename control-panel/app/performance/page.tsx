import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PostTable } from "@/components/PostTable";
import { Trend } from "@/components/Trend";
import { library } from "@/server/state/documents";
import { latestWeek } from "@/server/state/reports";
import {
  answersCited,
  longDate,
  scorecard,
  siteWeek,
  stopState,
  counted, stopWords,
  today,
} from "@/server/state/scorecard";
import { social } from "@/server/state/social";
import { syncArtifacts } from "@/server/skills/import";

export const dynamic = "force-dynamic";

// Performance: the week's read, the objectives, the site's last seven days, one row per campaign
// and the posts no campaign owns. Every figure has its date. The numbers come from site-ops'
// Plausible and Search Console pulls and social-ops' Buffer pull; a campaign's own posts and
// results are on its page under /campaigns, so each fact has one home. Campaigns are named by
// the plan's own names, never by an id.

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
        <GrowthLink />
      </div>
    );
  }
  const goal = new Map(card.objectives.map((o) => [o.id, o.name]));
  const site = siteWeek();
  const answers = answersCited();
  const posts = social();
  const byCampaign = new Map((posts?.groups ?? []).map((g) => [g.campaign, g.posts]));
  const week = latestWeek();
  const now = today();
  const planned = new Set(card.campaigns.map((c) => c.id));
  const loose = (posts?.groups ?? [])
    .filter((g) => !planned.has(g.campaign))
    .flatMap((g) => g.posts);

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-h2">Performance</h1>
          <GrowthLink />
        </div>
        <p className="mt-1 text-small text-neutral-600">
          {card.plan.approved
            ? `The marketing plan you agreed on ${longDate(card.plan.approved)}${card.plan.horizon ? `, running to ${longDate(card.plan.horizon)}` : ""}.`
            : "No marketing plan agreed yet. The objectives below come from the company page."}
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

      <section id="week" className="space-y-3 scroll-mt-24">
        <h2 className="micro-label">This week</h2>
        {week ? (
          <article className="panel space-y-2 p-5">
            <h3 className="text-h4">{week.title}</h3>
            {week.summary && <p className="whitespace-pre-line text-small">{week.summary}</p>}
            <div className="font-mono-data text-micro text-neutral-600">
              The performance read of {longDate(week.date)}
            </div>
          </article>
        ) : (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No weekly read yet. Performance writes one each Friday, or when you ask it on the Team page.
          </div>
        )}
      </section>

      <section id="objectives" className="space-y-4 scroll-mt-24">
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
                {o.baseline && (
                  <>
                    <dt className="text-neutral-600">Started from</dt>
                    <dd>{o.baseline}</dd>
                  </>
                )}
                {o.target && (
                  <>
                    <dt className="text-neutral-600">Aim</dt>
                    <dd>{o.target}</dd>
                  </>
                )}
                {o.by && (
                  <>
                    <dt className="text-neutral-600">By</dt>
                    <dd>{longDate(o.by)}</dd>
                  </>
                )}
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section id="site" className="space-y-4 scroll-mt-24">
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

      <section id="campaigns" className="space-y-4 scroll-mt-24">
        <h2 className="micro-label">Campaigns</h2>
        {card.campaigns.length === 0 ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            No campaign yet. Ask Campaigns on the Team page to plan one for an objective.
          </div>
        ) : (
          <div className="panel overflow-x-auto p-5">
            <table className="w-full text-small">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="py-1 pr-3 font-normal">Campaign</th>
                  <th className="py-1 pr-3 font-normal">Status</th>
                  <th className="py-1 pr-3 font-normal">Moves</th>
                  <th className="py-1 pr-3 text-right font-normal">Visitors, 7 days</th>
                  <th className="py-1 text-right font-normal">Posts</th>
                </tr>
              </thead>
              <tbody>
                {card.campaigns.map((c) => {
                  const stop = stopWords(stopState(c, now), counted(c));
                  return (
                    <tr key={c.id} className="border-t border-neutral-200 align-top">
                      <td className="py-2 pr-3">
                        <Link className="underline hover:text-primary" href={`/campaigns/${c.id}`}>
                          {c.name}
                        </Link>
                        {stop && <div className="text-micro text-neutral-600">{stop}</div>}
                      </td>
                      <td className="py-2 pr-3">{CAMPAIGN_STATUS[c.status] ?? c.status}</td>
                      <td className="py-2 pr-3">
                        {(c.serves ?? []).map((id) => goal.get(id)).filter(Boolean).join("; ") || "–"}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono-data">
                        {site?.campaigns.get(c.id) ?? "–"}
                      </td>
                      <td className="py-2 text-right font-mono-data">
                        {byCampaign.get(c.id)?.length ?? 0}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="posts" className="space-y-4 scroll-mt-24">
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
                <h3 className="text-h4">Posts outside a planned campaign</h3>
                <PostTable posts={loose} />
              </>
            )}
          </div>
        )}
      </section>

      <p className="font-mono-data text-micro text-neutral-600">
        {card.date ? `Plan as of ${longDate(card.date)}. ` : ""}Site and post figures refresh each day.
      </p>
    </div>
  );
}

// The audience workspace: followers, subscribers by buyer, each post against its channel's normal.
function GrowthLink() {
  return (
    <Link href="/performance/growth" className="text-small text-primary underline">
      Audience growth and what&apos;s working →
    </Link>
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

