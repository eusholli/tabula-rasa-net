import { headers } from "next/headers";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NewConversation } from "@/components/team/NewConversation";
import { ThreadList } from "@/components/team/ThreadList";
import { panelUser } from "@/server/identity";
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
  const shown = Math.min(10_000, Math.max(ARCHIVED_PAGE, Number(one(sp.n)) || ARCHIVED_PAGE));
  // In use: all of them, few by design, since a quiet one is archived. Archived: a page at a time.
  const { threads, total } = archivedView ? listThreads({ archived: true, q, limit: shown }) : listThreads();
  const archivedCount = archivedView ? total : countArchived();
  // Who may delete each row, worked out once here; the route and the runtime check again.
  const approver = isApprover(who);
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
          <NewConversation />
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
    </div>
  );
}
