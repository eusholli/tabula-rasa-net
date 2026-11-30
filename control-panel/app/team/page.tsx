import { headers } from "next/headers";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NewConversation } from "@/components/team/NewConversation";
import { ThreadList } from "@/components/team/ThreadList";
import { agoLabel, whenLabel } from "@/lib/when";
import { panelUser } from "@/server/identity";
import { areas, words } from "@/server/state/team";
import { ARCHIVED_PAGE, archivedCount as countArchived, isApprover, listThreads } from "@/server/state/web";

export const dynamic = "force-dynamic";

// The Team page: talk to the marketing team here as in Slack's #hq. Every conversation is open to
// everyone with access to the panel. Decisions the team needs are made by an approver, in Slack or here.
export default async function TeamPage({ searchParams }: PageProps<"/team">) {
  const who = panelUser(await headers());
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const archivedView = one(sp.view) === "archived";
  const q = one(sp.q).slice(0, 200).trim();
  // A console button's request, put in the box for the person to read and send; nothing is sent.
  const ask = one(sp.ask).slice(0, 2000);
  const shown = Math.min(10_000, Math.max(ARCHIVED_PAGE, Number(one(sp.n)) || ARCHIVED_PAGE));
  // In use: all of them, few by design, since a quiet one is archived. Archived: a page at a time.
  const { threads, total } = archivedView ? listThreads({ archived: true, q, limit: shown }) : listThreads();
  const archivedCount = archivedView ? total : countArchived();
  // Who may delete each row, worked out once here; the route and the runtime check again.
  const approver = isApprover(who);
  const team = areas();
  const more = new URLSearchParams({ view: "archived", n: String(shown + ARCHIVED_PAGE), ...(q ? { q } : {}) });
  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={15} />
      <section id="new" className="space-y-3">
        <h1 className="text-h2">Team</h1>
        <p className="text-small text-neutral-600">
          Ask the marketing team for anything, as you would in Slack. The right person takes it and answers in the
          conversation. When the work needs an approval, an approver decides it in the conversation or in Slack, and the answer comes back here.
        </p>
        {who ? (
          <NewConversation key={ask} initial={ask || undefined} draftKey="new:team" />
        ) : (
          <p className="panel-quiet p-4 text-small text-neutral-600">
            The panel does not know who you are, so you can read these conversations but not start one.
          </p>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-h3">{archivedView ? "Archived conversations" : "Conversations"}</h2>
          {archivedView ? (
            <Link href="/team" className="text-small text-neutral-600 underline hover:text-primary">
              Conversations in use
            </Link>
          ) : archivedCount ? (
            <Link href="/team?view=archived" className="text-small text-neutral-600 underline hover:text-primary">
              Archived ({archivedCount})
            </Link>
          ) : null}
        </div>
        {archivedView ? (
          <form action="/team" method="get" className="flex flex-wrap gap-2" role="search">
            <input type="hidden" name="view" value="archived" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Find by title, person or area"
              aria-label="Find an archived conversation"
              className="min-w-0 flex-1 rounded-md border-2 border-neutral-300 px-3 py-1 text-small"
            />
            <button type="submit" className="rounded-md border-2 border-neutral-300 px-3 py-1 text-small hover:border-primary hover:text-primary">
              Find
            </button>
          </form>
        ) : null}
        {threads.length === 0 ? (
          <div className="panel-quiet p-4 text-small text-neutral-600">
            {archivedView ? (q ? "No archived conversation matches that." : "Nothing is archived.") : "None yet. Ask the team something above to start one."}
          </div>
        ) : (
          <ThreadList
            threads={threads.map((t) => ({ ...t, mayDelete: !!who && (approver || t.startedBy.toLowerCase() === who.toLowerCase()) }))}
            archivedView={archivedView}
            canWrite={!!who}
          />
        )}
        {archivedView && total > threads.length ? (
          <div className="flex flex-wrap items-baseline gap-3">
            <Link href={`/team?${more}`} className="text-small text-neutral-600 underline hover:text-primary">
              Show more
            </Link>
            <span className="text-micro text-neutral-600">
              {threads.length} of {total}
            </span>
          </div>
        ) : null}
      </section>

      <section id="areas" className="space-y-3">
        <h2 className="text-h3">The areas</h2>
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
                      <Link href={`/team/area/${a.slug}`} className="after:absolute after:inset-0">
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
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
