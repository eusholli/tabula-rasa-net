import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InlineMd } from "@/components/InlineMd";
import { agoLabel, whenLabel } from "@/lib/when";
import { library } from "@/server/state/documents";
import {
  areaBySlug,
  offAgents,
  offNote,
  plain,
  words,
  type StatusReport,
} from "@/server/state/team";

export const dynamic = "force-dynamic";

// One area of the team: its latest report, what it needs from the user,
// what it recommends next, its documents, its schedule and its earlier reports.

const OUTCOME = {
  finished: "finished",
  stopped: "stopped before it finished",
  paused: "paused until the usage allowance resets",
} as const;

function Report({ r, full }: { r: StatusReport; full?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="font-mono-data text-micro text-neutral-600">
        {r.what} · {agoLabel(r.at)}
      </div>
      <h3 className="text-h4">
        {full ? <InlineMd text={plain(r.headline)} /> : words(r.headline)}
      </h3>
      {full && r.summary && (
        <p className="whitespace-pre-line text-small">
          <InlineMd text={plain(r.summary)} />
        </p>
      )}
    </div>
  );
}

export default async function AreaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const area = areaBySlug(slug);
  if (!area) notFound();
  const s = area.status;
  const r = s?.report;
  const docs = library().filter((d) => d.agent === area.agent);
  const off = offAgents();

  return (
    <div className="space-y-section-sm">
      <AutoRefresh />
      <div>
        <Link
          href="/team#areas"
          className="text-small text-neutral-600 hover:text-primary"
        >
          ← Team
        </Link>
        <h1 className="mt-2 text-h2">{area.name}</h1>
        <p className="mt-1 text-small text-neutral-600">{area.about}</p>
      </div>

      {s?.running && (
        <div className="panel-quiet p-4 text-small" role="status">
          Working now on: {s.running.what} (started {agoLabel(s.running.since)}
          ).
        </div>
      )}

      <section className="panel space-y-4 p-5">
        <h2 className="micro-label">Latest report</h2>
        {r ? (
          <Report r={r} full />
        ) : (
          <p className="text-small text-neutral-600">
            No report yet. Ask {area.name} anything on the{" "}
            <Link href="/team" className="underline hover:text-primary">Team page</Link> or in
            Slack and the answer shows here.
          </p>
        )}
        {s?.lastRun && r && s.lastRun.at > r.at && (
          <p className="text-micro text-neutral-600">
            Since then: {s.lastRun.what}, {OUTCOME[s.lastRun.outcome]}{" "}
            {agoLabel(s.lastRun.at)}.
          </p>
        )}
      </section>

      {r && r.decisions.length > 0 && (
        <section className="panel space-y-3 p-5">
          <h2 className="micro-label">Needs your decision</h2>
          <ul className="list-disc space-y-1 pl-5 text-small">
            {r.decisions.map((d, i) => (
              <li key={i}>
                <InlineMd text={plain(d)} />
              </li>
            ))}
          </ul>
          <p className="text-micro text-neutral-600">
            Answer in the conversation the report came in, on the Team page or in Slack.
          </p>
        </section>
      )}

      {r && r.next.length > 0 && (
        <section className="panel space-y-3 p-5">
          <h2 className="micro-label">Recommended next</h2>
          <ul className="space-y-3">
            {r.next.map((n, i) => {
              const note = offNote(n, off);
              return (
                <li key={i} className="text-small">
                  <span className="font-medium">{n.to}:</span>{" "}
                  <InlineMd text={plain(n.action)} />
                  {n.why && (
                    <span className="text-neutral-600">
                      {" "}
                      (<InlineMd text={plain(n.why)} />)
                    </span>
                  )}
                  {note && (
                    <div className="mt-1 text-micro text-neutral-600">
                      <InlineMd text={note} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="panel space-y-3 p-5">
        <h2 className="micro-label">Documents</h2>
        {docs.length === 0 ? (
          <p className="text-small text-neutral-600">None yet.</p>
        ) : (
          <ul className="space-y-2">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-baseline justify-between gap-2 text-small"
              >
                <Link
                  href={`/documents#${encodeURIComponent(d.id)}`}
                  className="underline hover:text-primary"
                >
                  {d.title}
                </Link>
                <span className="font-mono-data text-micro text-neutral-600">
                  Version {d.latest.v} · {agoLabel(d.latest.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {area.jobs.length > 0 && (
        <section className="panel space-y-3 p-5">
          <h2 className="micro-label">Coming up</h2>
          <ul className="space-y-1 text-small">
            {area.jobs.map((j) => (
              <li key={j.title}>
                {j.title}: {whenLabel(j.next)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {s && s.history.length > 0 && (
        <section className="space-y-3">
          <h2 className="micro-label">Earlier reports</h2>
          {s.history.map((h) => (
            <details key={h.at} className="panel p-5">
              <summary className="cursor-pointer">
                <Report r={h} />
              </summary>
              {h.summary && (
                <p className="mt-3 whitespace-pre-line text-small">
                  <InlineMd text={plain(h.summary)} />
                </p>
              )}
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
