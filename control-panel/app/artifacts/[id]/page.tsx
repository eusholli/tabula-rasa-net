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
// derived from the repo artifacts on each request.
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
    <div className="space-y-section-sm">
      <div>
        <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
          ← Overview
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-h2">{TITLES[id]}</h1>
          {card && <StatusBadge s={card.flag} />}
        </div>
        <div className="mt-1 font-mono-data text-micro text-neutral-600">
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
    <section className="panel p-6">
      <h2 className="mb-4 text-h3">{title}</h2>
      {children}
    </section>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="micro-label border-b-2 border-neutral-300 pb-2 pr-4 text-left">{children}</th>;
}

function Td({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <td
      className={`border-b border-neutral-300 py-2 pr-4 text-micro text-ink ${mono ? "font-mono-data whitespace-nowrap" : ""}`}
    >
      {children}
    </td>
  );
}

// Key/value line used by the metadata panels.
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-neutral-300 pb-1.5 text-micro">
      <span className="text-neutral-600">{label}</span>
      <span className="text-right font-mono-data text-ink">{value}</span>
    </div>
  );
}

function GeoAuditView() {
  const d = geoAuditDetail();
  return (
    <div className="space-y-section-sm">
      <Section title="Per-engine citation rates">
        {d.engines.length === 0 ? (
          <p className="text-small text-neutral-600">
            No citation report yet. Run a geo-audit sweep in a skill session.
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
                      <Td mono>{e.engine}</Td>
                      <Td mono>{e.rows}</Td>
                      <Td mono>{e.cited}</Td>
                      <Td mono>{(e.rate * 100).toFixed(0)}%</Td>
                      <Td mono>
                        {e.citationTarget !== undefined
                          ? `≥ ${(e.citationTarget * 100).toFixed(0)}%`
                          : "none set"}
                      </Td>
                      <Td>
                        {e.citationFlag ? (
                          <StatusBadge s={e.citationFlag} />
                        ) : (
                          <span className="text-neutral-400">informational</span>
                        )}
                      </Td>
                      <Td mono>{e.brandRows > 0 ? `${e.brandMentioned}/${e.brandRows}` : "no v3 rows"}</Td>
                      <Td mono>{e.brandRate !== null ? `${(e.brandRate * 100).toFixed(0)}%` : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 font-mono-data text-micro text-neutral-600">
              {d.totalRows} sweep rows
              {d.newestRowAt ? ` · newest row ${new Date(d.newestRowAt).toLocaleString()}` : ""}
            </p>
          </>
        )}
      </Section>

      <GeoPromptsSection />

      <Section title="Optional layers">
        <div className="space-y-1.5">
          {d.layers.map((l) => (
            <Row
              key={l.name}
              label={l.name}
              value={
                l.present && l.updatedAt
                  ? `present · updated ${new Date(l.updatedAt).toLocaleString()}`
                  : "not run"
              }
            />
          ))}
        </div>
      </Section>

      <Section title="Metric history">
        <p className="mb-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
          From the metrics projection (one entry per artifact import). Trend claims need 3+
          frozen-spine sweeps; a single-run shift is sampling noise.
        </p>
        {d.history.length === 0 ? (
          <p className="text-small text-neutral-600">No metrics recorded yet.</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {d.history.map((h) => (
              <div key={h.key}>
                <div className="micro-label mb-2">{h.key}</div>
                <ul className="space-y-1.5">
                  {h.points.map((p, i) => (
                    <li
                      key={i}
                      className="flex items-baseline justify-between gap-3 border-b border-neutral-300 pb-1.5 text-micro"
                    >
                      <span className="text-neutral-600">
                        {new Date(p.capturedAt).toLocaleString()}
                      </span>
                      <span className="font-mono-data text-ink">{(p.value * 100).toFixed(0)}%</span>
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

// Binary outcome chip. The brand palette carries no green/red pair, so the
// good state is primary blue and the gap state is outlined amber, matching
// the flag language in StatusBadge.
function BoolChip({ ok, trueText, falseText }: { ok: boolean; trueText: string; falseText: string }) {
  return <span className={`flag ${ok ? "flag-met" : "flag-watch"}`}>{ok ? trueText : falseText}</span>;
}

function PromptCell({ c }: { c: GeoPromptCell }) {
  return (
    <div className="border-t border-neutral-300 py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="font-mono-data w-20 shrink-0 text-micro text-ink">{c.engine}</span>
        <BoolChip ok={c.cited} trueText="cited" falseText="not cited" />
        {c.brandMentioned !== null && (
          <BoolChip ok={c.brandMentioned} trueText="brand mentioned" falseText="no brand mention" />
        )}
        {c.urls.length === 0 && <span className="flag flag-alert">no sources cited</span>}
        {c.competitors.map((name) => (
          <span key={name} className="flag flag-none">
            {name}
          </span>
        ))}
        {c.localized === false && (
          <span className="text-micro text-neutral-400">region not localized</span>
        )}
        <span className="font-mono-data ml-auto text-micro text-neutral-600">
          {c.runs} {c.runs === 1 ? "run" : "runs"}
          {c.timestamp ? ` · latest ${new Date(c.timestamp).toLocaleDateString()}` : ""}
          {c.model ? ` · ${c.model}` : ""}
        </span>
      </div>
      <details className="mt-2">
        <summary className="tag-lockup cursor-pointer select-none text-micro text-primary hover:underline">
          response details
        </summary>
        <div className="panel-quiet mt-2 space-y-3 p-4">
          {c.answerExcerpt ? (
            <p className="text-micro leading-relaxed text-neutral-600">
              {c.answerExcerpt}
              {c.answerChars !== null && c.answerChars > c.answerExcerpt.length && (
                <span className="text-neutral-400">
                  {" "}
                  … ({c.answerChars.toLocaleString()} chars total)
                </span>
              )}
            </p>
          ) : (
            <p className="text-micro italic text-neutral-400">
              No answer excerpt on this row (it predates schema v4); the next sweep records one.
              Full payloads land in the gitignored raw/ sidecar under research/&lt;slug&gt;/geo-audit/.
            </p>
          )}
          {c.brandMentioned && c.mentionExcerpt && (
            <blockquote className="border-l-2 border-primary pl-3 text-micro italic text-neutral-600">
              “{c.mentionExcerpt}”
            </blockquote>
          )}
          {c.urls.length > 0 ? (
            <ul className="space-y-1">
              {c.urls.map((u) => {
                const own = c.ownUrls.includes(u);
                return (
                  <li key={u} className="flex flex-wrap items-baseline gap-2 text-micro">
                    <span
                      className={`font-mono-data break-all ${own ? "text-primary" : "text-neutral-600"}`}
                    >
                      {u}
                    </span>
                    {own && <span className="flag flag-met shrink-0">own domain</span>}
                  </li>
                );
              })}
              {c.extraUrls > 0 && (
                <li className="text-micro text-neutral-400">+{c.extraUrls} more</li>
              )}
            </ul>
          ) : (
            <p className="text-micro text-neutral-400">The answer cited no sources.</p>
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
        <p className="text-small text-neutral-600">
          No sweep rows yet. Run a geo-audit sweep in a skill session.
        </p>
      ) : (
        <>
          <p className="mb-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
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
            <p className="mb-4 text-micro text-secondary">
              Staged but never answered: {d.neverRun.join(" · ")}
            </p>
          )}
          <div className="space-y-4">
            {d.groups.map((g) => (
              <div key={g.queryText} className="panel p-4">
                <div className="text-body text-ink">{g.queryText}</div>
                <div className="mb-3 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-neutral-600">
                  {g.persona && <span>{g.persona}</span>}
                  {g.stage && <span>· {g.stage}</span>}
                  {g.region && <span>· {g.region}</span>}
                  {g.kind && <span className="flag flag-none">{g.kind}</span>}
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
        <p className="text-small text-neutral-600">
          No brand-kit.json yet. Run the brand-kit skill.
        </p>
      </Section>
    );
  }
  return (
    <div className="space-y-section-sm">
      <Section title="Color palette">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {d.palette.map((p) => (
            <div key={p.hex} className="panel p-3">
              <div
                className="h-12 w-full rounded-md border-2 border-neutral-300"
                style={{ backgroundColor: p.hex }}
              />
              <div className="font-mono-data mt-2 text-micro text-ink">{p.hex}</div>
              <div className="text-micro text-neutral-600">
                {p.varName ?? p.sources.join(", ")} · {p.confidence}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <div className="flex flex-wrap gap-2">
          {d.fonts.map((f) => (
            <span key={f} className="flag flag-none">
              {f}
            </span>
          ))}
        </div>
      </Section>

      <Section title={`Voice descriptors${d.voiceStatus ? ` · ${d.voiceStatus}` : ""}`}>
        <div className="space-y-5">
          {d.descriptors.map((v) => (
            <div key={v.name}>
              <h3 className="text-h4">{v.name}</h3>
              <p className="mt-1 max-w-[var(--container-max-prose)] text-small text-neutral-600">
                {v.note}
              </p>
              {v.quote && (
                <blockquote className="mt-2 border-l-2 border-secondary pl-3 text-small italic text-neutral-600">
                  “{v.quote}”
                </blockquote>
              )}
            </div>
          ))}
        </div>
        {d.pillars.length > 0 && (
          <p className="mt-5 text-micro text-neutral-600">
            Positioning pillars: {d.pillars.join(" · ")}
          </p>
        )}
      </Section>

      <p className="font-mono-data text-micro text-neutral-600">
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
        <p className="text-small text-neutral-600">
          No dated sweep yet. Run the content-radar skill; sweeps land in
          research/&lt;slug&gt;/&lt;date&gt;/.
        </p>
      ) : (
        <div className="space-y-6">
          {d.sweeps.map((s) => (
            <div key={s.date}>
              <div className="mb-2 flex items-center gap-2">
                <span className="font-mono-data text-small text-ink">{s.date}</span>
                {s.isLatest && <span className="flag flag-met">latest</span>}
              </div>
              <ul className="space-y-1.5">
                {s.files.map((f) => (
                  <li
                    key={f.name}
                    className="flex items-baseline justify-between gap-3 border-b border-neutral-300 pb-1.5 text-micro"
                  >
                    <span className="font-mono-data text-neutral-600">{f.name}</span>
                    <span className="font-mono-data text-ink">{f.sizeKb} KB</span>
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
      <div className="space-y-1.5">
        <Row label="proof-points.md" value={d.proofLedger.present ? "present" : "missing"} />
        {d.proofLedger.present && (
          <>
            <Row
              label="updated"
              value={
                d.proofLedger.updatedAt
                  ? new Date(d.proofLedger.updatedAt).toLocaleString()
                  : "unknown"
              }
            />
            <Row label="size" value={`${d.proofLedger.sizeKb} KB`} />
          </>
        )}
      </div>
      <p className="mt-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
        The claim-to-proof ledger is internal-only by decision: recorded, verify-gated, never
        rendered on the public site. The panel shows metadata only.
      </p>
    </Section>
  );
}
