import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { artifactStatus } from "@/server/state/artifactStatus";
import {
  brandKitDetail,
  contentRadarDetail,
  geoAuditDetail,
  websiteDetail,
} from "@/server/state/artifactDetails";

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

