import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { artifactStatus } from "@/server/state/artifactStatus";
import {
  brandKitDetail,
  contentRadarDetail,
  geoAuditDetail,
  geoPromptMatrix,
  websiteDetail,
} from "@/server/state/artifactDetails";
import type { GeoPromptCell } from "@/server/state/artifactDetails";

export const dynamic = "force-dynamic";

// Drill-down pages behind the artifact cards. Everything rendered here is
// read-only, derived from the repo artifacts on each request.
const TITLES: Record<string, string> = {
  "geo-audit": "GEO Audit",
  "brand-kit": "Brand Kit",
  "content-radar": "Content Radar",
  website: "Website",
};

export default async function ArtifactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(id in TITLES)) notFound();
  const card = artifactStatus().find((a) => a.id === id) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-blue-600 hover:underline">
          ← Overview
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="text-lg font-semibold">{TITLES[id]}</h1>
          {card && <StatusBadge s={card.flag} />}
        </div>
        <div className="mt-0.5 text-xs text-gray-400">
          {card?.updatedAt
            ? `updated ${new Date(card.updatedAt).toLocaleString()} · ${card.ageDays}d ago`
            : "no artifact yet"}
        </div>
      </div>

      {id === "geo-audit" && <GeoAuditView />}
      {id === "brand-kit" && <BrandKitView />}
      {id === "content-radar" && <ContentRadarView />}
      {id === "website" && <WebsiteView />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-gray-700">{title}</h2>
      {children}
    </section>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="border-b border-gray-200 pb-1.5 pr-4 text-left text-xs font-semibold text-gray-500">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="border-b border-gray-100 py-1.5 pr-4 text-xs text-gray-700">{children}</td>;
}

function GeoAuditView() {
  const d = geoAuditDetail();
  return (
    <div className="space-y-6">
      <Section title="Per-engine citation rates">
        {d.engines.length === 0 ? (
          <p className="text-sm text-gray-500">
            No citation report yet. Run a geo-audit sweep in a Cline session.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <Th>Engine</Th>
                    <Th>Sweep rows</Th>
                    <Th>Cited</Th>
                    <Th>Citation rate</Th>
                    <Th>Target</Th>
                    <Th>Flag</Th>
                    <Th>Brand mentions</Th>
                    <Th>Mention rate</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.engines.map((e) => (
                    <tr key={e.engine} className="align-top">
                      <Td>
                        <span className="font-medium">{e.engine}</span>
                      </Td>
                      <Td>{e.rows}</Td>
                      <Td>{e.cited}</Td>
                      <Td>{(e.rate * 100).toFixed(0)}%</Td>
                      <Td>
                        {e.citationTarget !== undefined
                          ? `≥ ${(e.citationTarget * 100).toFixed(0)}%`
                          : "none set"}
                      </Td>
                      <Td>
                        {e.citationFlag ? (
                          <StatusBadge s={e.citationFlag} />
                        ) : (
                          <span className="text-gray-400">informational</span>
                        )}
                      </Td>
                      <Td>{e.brandRows > 0 ? `${e.brandMentioned}/${e.brandRows}` : "no v3 rows"}</Td>
                      <Td>{e.brandRate !== null ? `${(e.brandRate * 100).toFixed(0)}%` : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-gray-400">
              {d.totalRows} sweep rows
              {d.newestRowAt ? ` · newest row ${new Date(d.newestRowAt).toLocaleString()}` : ""}
            </p>
          </>
        )}
      </Section>

      <GeoPromptsSection />

      <Section title="Optional layers">
        <div className="space-y-1">
          {d.layers.map((l) => (
            <div key={l.name} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-gray-500">{l.name}</span>
              <span className="text-gray-700">
                {l.present && l.updatedAt
                  ? `present · updated ${new Date(l.updatedAt).toLocaleString()}`
                  : "not run"}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Metric history">
        <p className="mb-3 text-xs text-gray-400">
          From the metrics projection (one entry per artifact import). Trend claims need 3+
          frozen-spine sweeps; a single-run shift is sampling noise.
        </p>
        {d.history.length === 0 ? (
          <p className="text-sm text-gray-500">No metrics recorded yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {d.history.map((h) => (
              <div key={h.key}>
                <div className="mb-1 font-mono text-xs text-gray-500">{h.key}</div>
                <ul className="space-y-0.5">
                  {h.points.map((p, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-gray-500">{new Date(p.capturedAt).toLocaleString()}</span>
                      <span className="text-gray-700">{(p.value * 100).toFixed(0)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

// --- GEO prompts & responses -------------------------------------------------

function BoolChip({ ok, trueText, falseText }: { ok: boolean; trueText: string; falseText: string }) {
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs ${
        ok
          ? "border-green-300 bg-green-50 text-green-800"
          : "border-red-300 bg-red-50 text-red-700"
      }`}
    >
      {ok ? trueText : falseText}
    </span>
  );
}

function PromptCell({ c }: { c: GeoPromptCell }) {
  return (
    <div className="border-t border-gray-100 py-2 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="w-20 shrink-0 font-mono text-xs font-medium text-gray-700">{c.engine}</span>
        <BoolChip ok={c.cited} trueText="cited" falseText="not cited" />
        {c.brandMentioned !== null && (
          <BoolChip ok={c.brandMentioned} trueText="brand mentioned" falseText="no brand mention" />
        )}
        {c.urls.length === 0 && (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
            no sources cited
          </span>
        )}
        {c.competitors.map((name) => (
          <span
            key={name}
            className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600"
          >
            {name}
          </span>
        ))}
        {c.localized === false && <span className="text-xs text-gray-400">region not localized</span>}
        <span className="ml-auto text-xs text-gray-400">
          {c.runs} {c.runs === 1 ? "run" : "runs"}
          {c.timestamp ? ` · latest ${new Date(c.timestamp).toLocaleDateString()}` : ""}
          {c.model ? ` · ${c.model}` : ""}
        </span>
      </div>
      <details className="mt-1.5">
        <summary className="cursor-pointer select-none text-xs text-blue-600 hover:underline">
          response details
        </summary>
        <div className="mt-2 space-y-2 rounded-md border border-gray-100 bg-gray-50 p-3">
          {c.answerExcerpt ? (
            <p className="text-xs leading-relaxed text-gray-700">
              {c.answerExcerpt}
              {c.answerChars !== null && c.answerChars > c.answerExcerpt.length && (
                <span className="text-gray-400"> … ({c.answerChars.toLocaleString()} chars total)</span>
              )}
            </p>
          ) : (
            <p className="text-xs italic text-gray-400">
              No answer excerpt on this row (it predates schema v4); the next sweep records one.
              Full payloads land in the gitignored raw/ sidecar under research/&lt;slug&gt;/geo-audit/.
            </p>
          )}
          {c.brandMentioned && c.mentionExcerpt && (
            <blockquote className="border-l-2 border-green-300 pl-3 text-xs italic text-gray-600">
              “{c.mentionExcerpt}”
            </blockquote>
          )}
          {c.urls.length > 0 ? (
            <ul className="space-y-0.5">
              {c.urls.map((u) => {
                const own = c.ownUrls.includes(u);
                return (
                  <li key={u} className="flex flex-wrap items-baseline gap-1.5 text-xs">
                    <span
                      className={`break-all font-mono ${own ? "font-semibold text-green-700" : "text-gray-600"}`}
                    >
                      {u}
                    </span>
                    {own && (
                      <span className="shrink-0 rounded-full border border-green-300 bg-green-50 px-1.5 py-0.5 text-xs text-green-800">
                        own domain
                      </span>
                    )}
                  </li>
                );
              })}
              {c.extraUrls > 0 && <li className="text-xs text-gray-400">+{c.extraUrls} more</li>}
            </ul>
          ) : (
            <p className="text-xs text-gray-400">The answer cited no sources.</p>
          )}
        </div>
      </details>
    </div>
  );
}

// The verbatim buyer queries from the sweep matrix and each engine's latest
// answer: cited or not, brand mention, competitors named, answer excerpt and
// cited URLs. Server-rendered; expanders are native <details>, no client JS.
function GeoPromptsSection() {
  const d = geoPromptMatrix();
  return (
    <Section title="Prompts & responses">
      {d.groups.length === 0 ? (
        <p className="text-sm text-gray-500">
          No sweep rows yet. Run a geo-audit sweep in a Cline session.
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs text-gray-400">
            {d.stagedQueries !== null
              ? `${d.stagedQueries} queries staged in the matrix${
                  d.stagedEngines?.length ? ` (${d.stagedEngines.join(", ")})` : ""
                } · `
              : ""}
            {d.groups.length} queries with answers
            {d.latestRunAt ? ` · newest row ${new Date(d.latestRunAt).toLocaleString()}` : ""}.
            Latest result per engine; run counts span the whole append-only log.
          </p>
          {d.neverRun.length > 0 && (
            <p className="mb-3 text-xs text-amber-700">
              Staged but never answered: {d.neverRun.join(" · ")}
            </p>
          )}
          <div className="space-y-3">
            {d.groups.map((g) => (
              <div key={g.queryText} className="rounded-lg border border-gray-200 p-3">
                <div className="text-sm font-medium text-gray-800">{g.queryText}</div>
                <div className="mb-2 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-400">
                  {g.persona && <span>{g.persona}</span>}
                  {g.stage && <span>· {g.stage}</span>}
                  {g.region && <span>· {g.region}</span>}
                  {g.kind && (
                    <span className="rounded-full border border-gray-300 px-1.5 py-0.5 text-gray-500">
                      {g.kind}
                    </span>
                  )}
                  <span>
                    · {g.runs} {g.runs === 1 ? "run" : "runs"} total
                  </span>
                </div>
                {g.cells.map((c) => (
                  <PromptCell key={c.engine} c={c} />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </Section>
  );
}

function BrandKitView() {
  const d = brandKitDetail();
  if (!d) {
    return (
      <Section title="Brand kit">
        <p className="text-sm text-gray-500">No brand-kit.json yet. Run the brand-kit skill.</p>
      </Section>
    );
  }
  return (
    <div className="space-y-6">
      <Section title="Color palette">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {d.palette.map((p) => (
            <div key={p.hex} className="rounded-lg border border-gray-200 p-2">
              <div className="h-10 w-full rounded" style={{ backgroundColor: p.hex }} />
              <div className="mt-1.5 font-mono text-xs text-gray-700">{p.hex}</div>
              <div className="text-xs text-gray-400">
                {p.varName ?? p.sources.join(", ")} · {p.confidence}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <div className="flex flex-wrap gap-2">
          {d.fonts.map((f) => (
            <span key={f} className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-700">
              {f}
            </span>
          ))}
        </div>
      </Section>

      <Section title={`Voice descriptors${d.voiceStatus ? ` · ${d.voiceStatus}` : ""}`}>
        <div className="space-y-4">
          {d.descriptors.map((v) => (
            <div key={v.name}>
              <div className="text-sm font-medium text-gray-800">{v.name}</div>
              <p className="mt-0.5 text-xs text-gray-600">{v.note}</p>
              {v.quote && (
                <blockquote className="mt-1 border-l-2 border-gray-200 pl-3 text-xs italic text-gray-500">
                  “{v.quote}”
                </blockquote>
              )}
            </div>
          ))}
        </div>
        {d.pillars.length > 0 && (
          <p className="mt-4 text-xs text-gray-400">Positioning pillars: {d.pillars.join(" · ")}</p>
        )}
      </Section>

      <p className="text-xs text-gray-400">
        extracted {d.generatedAt ? new Date(d.generatedAt).toLocaleString() : "unknown"} from{" "}
        {d.sourceUrl ?? "unknown source"}
      </p>
    </div>
  );
}

function ContentRadarView() {
  const d = contentRadarDetail();
  return (
    <Section title="Content sweeps">
      {d.sweeps.length === 0 ? (
        <p className="text-sm text-gray-500">
          No dated sweep yet. Run the content-radar skill; sweeps land in research/&lt;slug&gt;/&lt;date&gt;/.
        </p>
      ) : (
        <div className="space-y-5">
          {d.sweeps.map((s) => (
            <div key={s.date}>
              <div className="mb-1 flex items-center gap-2">
                <span className="text-sm font-medium text-gray-800">{s.date}</span>
                {s.isLatest && (
                  <span className="rounded-full border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs text-blue-800">
                    latest
                  </span>
                )}
              </div>
              <ul className="space-y-0.5">
                {s.files.map((f) => (
                  <li key={f.name} className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-mono text-gray-600">{f.name}</span>
                    <span className="text-gray-400">{f.sizeKb} KB</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function WebsiteView() {
  const d = websiteDetail();
  return (
    <Section title="Proof ledger">
      <div className="space-y-1 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-gray-500">proof-points.md</span>
          <span className="text-gray-700">{d.proofLedger.present ? "present" : "missing"}</span>
        </div>
        {d.proofLedger.present && (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-gray-500">updated</span>
              <span className="text-gray-700">
                {d.proofLedger.updatedAt ? new Date(d.proofLedger.updatedAt).toLocaleString() : "unknown"}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-gray-500">size</span>
              <span className="text-gray-700">{d.proofLedger.sizeKb} KB</span>
            </div>
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-gray-400">
        The claim-to-proof ledger is internal-only by decision: recorded, verify-gated, never
        rendered on the public site. The panel shows metadata only.
      </p>
    </Section>
  );
}

