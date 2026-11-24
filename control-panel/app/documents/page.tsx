import { library, type LibraryDoc, type LibraryVersion } from "@/server/state/documents";

export const dynamic = "force-dynamic";

// Every document the team has sent the user, by area, with each version as Word, PDF or text.
// An edited copy sent back from here opens a conversation on the Team page, where the team answers.

const STATUS: Record<LibraryVersion["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "flag-watch" },
  agreed: { label: "Agreed", cls: "flag-ok" },
  published: { label: "Live", cls: "flag-met" },
};

const ERRORS: Record<string, string> = {
  nofile: "Choose a file first.",
  kind: "Send a Word file (.docx) or plain text.",
  size: "That file is larger than 20 MB.",
  nodoc: "That document is no longer in the library.",
  who: "The panel does not know who you are, so it cannot send this. Ask the operator to make your login your email.",
};

const BUTTON =
  "tag-lockup rounded-md border-2 border-neutral-300 px-3 py-1.5 text-micro transition-colors hover:border-primary hover:text-primary";

const OPEN =
  "tag-lockup rounded-md border-2 border-primary px-3 py-1.5 text-micro text-primary transition-colors hover:bg-primary hover:text-panel";

function when(at: string): string {
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function Downloads({ id, ver }: { id: string; ver: LibraryVersion }) {
  const base = `/api/documents/${encodeURIComponent(id)}/${ver.v}`;
  return (
    <div className="flex flex-wrap gap-2">
      {ver.files.some((f) => f.kind === "pdf") && (
        <a href={`${base}/pdf?view=1`} target="_blank" rel="noopener" className={OPEN}>
          Open
        </a>
      )}
      {ver.files.map((f) => (
        <a key={f.kind} href={`${base}/${f.kind}`} className={BUTTON}>
          {f.label}
        </a>
      ))}
    </div>
  );
}

function SendBack({ doc }: { doc?: LibraryDoc }) {
  return (
    <form action="/api/documents/upload" method="post" encType="multipart/form-data" className="flex flex-wrap items-center gap-2">
      {doc && <input type="hidden" name="doc" value={doc.id} />}
      <input type="file" name="file" accept=".docx,.md,.markdown,.txt" required className="text-small" />
      <input type="text" name="note" placeholder="A note for the team (optional)" className="min-w-0 flex-1 rounded-md border-2 border-neutral-300 px-2 py-1 text-small" />
      <button type="submit" className={BUTTON}>
        {doc ? "Send back" : "Send"}
      </button>
    </form>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { sent, error } = await searchParams;
  const docs = library(); // newest first, one list: a new document always lands at the top

  return (
    <div className="space-y-section-sm">
      <div>
        <h1 className="text-h2">Documents</h1>
        <p className="mt-1 text-small text-neutral-600">
          Everything the team has sent you. Open a document to read it here, or download a Word copy, edit it, and send it
          back; the team reads your changes and answers on the Team page.
        </p>
      </div>

      {sent && (
        <div className="panel-quiet p-4 text-small" role="status">
          Sent: “{sent}”. The team will answer on the Team page.
        </div>
      )}
      {error && (
        <div className="panel-quiet p-4 text-small" role="alert">
          {ERRORS[error] ?? "That did not send. Try again."}
        </div>
      )}

      {docs.length === 0 && (
        <div className="panel-empty p-6 text-small text-neutral-600">
          Nothing here yet. Documents the team sends you appear here.
        </div>
      )}

      {docs.length > 0 && (
        <section className="space-y-3">
          {docs.map((d) => (
            <article key={d.id} id={d.id} className="panel space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-h4">{d.title}</h3>
                <span className={`flag ${STATUS[d.latest.status].cls}`}>{STATUS[d.latest.status].label}</span>
              </div>
              <div className="font-mono-data text-micro text-neutral-600">
                {d.area} · Version {d.latest.v} · {when(d.latest.at)}
              </div>
              {d.latest.note && <p className="text-small">{d.latest.note}</p>}
              <Downloads id={d.id} ver={d.latest} />
              <details>
                <summary className="cursor-pointer text-small text-neutral-600">Send back an edited copy</summary>
                <div className="mt-3">
                  <SendBack doc={d} />
                </div>
              </details>
              {d.earlier.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-small text-neutral-600">Earlier versions ({d.earlier.length})</summary>
                  <ul className="mt-3 space-y-3">
                    {d.earlier.map((ver) => (
                      <li key={ver.v} className="space-y-2">
                        <div className="font-mono-data text-micro text-neutral-600">
                          Version {ver.v} · {when(ver.at)} · {STATUS[ver.status].label}
                        </div>
                        {ver.note && <p className="text-small">{ver.note}</p>}
                        <Downloads id={d.id} ver={ver} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          ))}
        </section>
      )}

      <section className="panel space-y-3 p-5">
        <h2 className="text-h4">Send the team a file</h2>
        <p className="text-small text-neutral-600">A Word or text file that is not one of the documents above. The team reads it and answers in #hq.</p>
        <SendBack />
      </section>
    </div>
  );
}
