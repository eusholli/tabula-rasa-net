import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PostTable } from "@/components/PostTable";
import { askHref } from "@/lib/ask";
import { paths } from "@/server/paths";
import { library } from "@/server/state/documents";
import {
  campaignById,
  longDate,
  scorecard,
  siteWeek,
  stopState,
  counted, stopWords,
  today,
} from "@/server/state/scorecard";
import { social } from "@/server/state/social";

export const dynamic = "force-dynamic";

// One campaign: the bundle in research/<slug>/campaigns/<id>/campaign.md, its stop rule and
// where it stands, its pieces, the posts that carry its id and the visitors they sent, and its
// results. The page only reads. Each action puts a request in the Team page's box for the person
// to send, so a change goes through the agent that owns the file.

const STATUS: Record<string, string> = { live: "Running", planned: "Planned", ended: "Ended" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = campaignById(id);
  if (!c) notFound();
  const goal = new Map((scorecard()?.objectives ?? []).map((o) => [o.id, o.name]));
  const moves = (c.serves ?? []).map((o) => goal.get(o)).filter(Boolean);
  const stop = stopWords(stopState(c, today()), counted(c));
  const site = siteWeek();
  const posts = social()?.groups.find((g) => g.campaign === c.id)?.posts ?? [];
  const docs = new Map(library().map((d) => [d.title.toLowerCase(), d.id]));
  const file = `research/${paths.slug}/campaigns/${c.id}/campaign.md`;

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <div>
        <Link href="/campaigns" className="text-small text-neutral-600 hover:text-primary">
          ← Campaigns
        </Link>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-h2">{c.name}</h1>
          <span className={`flag ${c.status === "live" ? "flag-ok" : "flag-none"}`}>
            {STATUS[c.status] ?? c.status}
          </span>
        </div>
        {c.theme && <p className="mt-1 text-small">{c.theme}</p>}
      </div>

      <section className="panel space-y-3 p-5">
        <h2 className="micro-label">The campaign</h2>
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
          {c.channels && (
            <>
              <dt className="text-neutral-600">Where</dt>
              <dd>{c.channels.join("; ")}</dd>
            </>
          )}
          {c.target && !/^The objectives it serves/i.test(c.target) && (
            <>
              <dt className="text-neutral-600">Aim</dt>
              <dd>{c.target}</dd>
            </>
          )}
        </dl>
      </section>

      {c.stop && (
        <section className="panel space-y-2 p-5">
          <h2 className="micro-label">When we stop</h2>
          <p className="text-small">{c.stop}</p>
          {stop && <p className="text-small font-medium">{stop}</p>}
        </section>
      )}

      <section className="panel space-y-3 p-5">
        <h2 className="micro-label">Pieces</h2>
        {c.pieces.length === 0 ? (
          <p className="text-small text-neutral-600">
            No pieces listed yet. Ask Campaigns to name what this campaign needs.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-small">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="py-1 pr-3 font-normal">Piece</th>
                  <th className="py-1 pr-3 font-normal">Writer</th>
                  <th className="py-1 pr-3 font-normal">Channel</th>
                  <th className="py-1 pr-3 font-normal">Date</th>
                  <th className="py-1 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {c.pieces.map((p, i) => {
                  const doc = docs.get(p.piece.toLowerCase());
                  return (
                    <tr key={i} className="border-t border-neutral-200">
                      <td className="py-1 pr-3">
                        {doc ? (
                          <Link
                            className="underline hover:text-primary"
                            href={`/documents#${encodeURIComponent(doc)}`}
                          >
                            {p.piece}
                          </Link>
                        ) : (
                          p.piece
                        )}
                      </td>
                      <td className="py-1 pr-3">{p.writer}</td>
                      <td className="py-1 pr-3">{p.channel}</td>
                      <td className="py-1 pr-3">
                        {/^\d{4}-\d{2}-\d{2}$/.test(p.date) ? longDate(p.date) : p.date}
                      </td>
                      <td className="py-1">{p.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="micro-label">Posts and visitors</h2>
        <p className="text-small">
          <span className="text-neutral-600">Visitors from its links, last seven days: </span>
          {site ? (site.campaigns.get(c.id) ?? 0) : "not counted yet"}
          {site && (
            <span className="font-mono-data text-micro text-neutral-600">
              {" "}· to {longDate(site.date)}
            </span>
          )}
        </p>
        {posts.length === 0 ? (
          <p className="text-small text-neutral-600">No post carrying this campaign has gone out through Buffer yet.</p>
        ) : (
          <PostTable posts={posts} />
        )}
      </section>

      <section className="panel space-y-2 p-5">
        <h2 className="micro-label">Results</h2>
        {c.results ? (
          <p className="whitespace-pre-line text-small">{c.results}</p>
        ) : (
          <p className="text-small text-neutral-600">
            No result recorded yet. Campaigns writes it from the Friday review.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="micro-label">Ask the team</h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-small">
          <Link
            className="underline hover:text-primary"
            href={askHref(`Campaigns: change the ${c.id} campaign (${file}). `)}
          >
            Change this campaign
          </Link>
          <Link
            className="underline hover:text-primary"
            href={askHref(`Content: draft the next piece for the ${c.id} campaign, with ${file} as the source. `)}
          >
            Draft the next piece
          </Link>
          <Link
            className="underline hover:text-primary"
            href={askHref(`Performance: read the ${c.id} campaign against its stop rule (${file}). `)}
          >
            Review against its stop rule
          </Link>
        </p>
        <p className="text-micro text-neutral-600">
          Each opens the Team page with the request written in. Nothing is sent until you press Send.
        </p>
      </section>
    </div>
  );
}
