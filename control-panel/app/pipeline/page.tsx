import Link from "next/link";
import { loadPipeline, type PipelineRow } from "@/server/state/pipeline";

export const dynamic = "force-dynamic";

// The outbound loop's aggregates: what the CRM holds, counted by the segment,
// contract version and signal that chose each account. Records live in the CRM;
// this page never shows a company or a person, because the file it reads has none.
export default function PipelinePage() {
  const p = loadPipeline();

  if (!p) {
    return (
      <div className="space-y-4">
        <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
          ← Overview
        </Link>
        <h1 className="text-h2">Pipeline</h1>
        <div className="panel-empty p-5 text-small text-neutral-600">
          No pipeline counts yet. Set up the outbound skill (/outbound), then run
          gtm.py pipeline-pull; it writes research/&lt;slug&gt;/gtm-os/pipeline.json.
        </div>
      </div>
    );
  }

  const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const t = p.totals;

  return (
    <div className="space-y-section-sm">
      <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
        ← Overview
      </Link>

      <div>
        <div className="micro-label">Outbound pipeline</div>
        <h1 className="mt-1 text-h2">Pipeline by segment, signal and contract</h1>
        <div className="mt-1 font-mono-data text-micro text-neutral-600">
          {p.crm} · pulled {p.generated.slice(0, 16).replace("T", " ")} · current contract{" "}
          {p.contractCurrent}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Attributed accounts" value={String(t.accounts_attributed)} />
        <Stat label="Deals" value={String(t.deals)} />
        <Stat label="Pipeline value" value={money(t.pipeline_value)} />
        <Stat
          label="Deals with no source signal"
          value={String(t.deals_unattributed)}
          warn={t.deals_unattributed > 0}
        />
      </div>

      <Section title="By segment">
        <Breakdown rows={p.bySegment} head="Segment" money={money} />
      </Section>

      <Section title="By source signal">
        <Breakdown rows={p.bySignal} head="Signal" money={money} />
      </Section>

      <Section title="By contract version">
        <p className="mb-3 text-micro text-neutral-600">
          Compare conversion within one version only. A new version restarts the count.
        </p>
        <Breakdown rows={p.byVersion} head="Version" money={money} />
      </Section>

      <div className="grid gap-section-sm lg:grid-cols-2">
        <Section title="Deals by stage">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Stage</Th>
                <Th>Deals</Th>
                <Th>Value</Th>
              </tr>
            </thead>
            <tbody>
              {p.stages.map((s) => (
                <tr key={s.key}>
                  <Td mono>{s.key}</Td>
                  <Td mono>{s.deals}</Td>
                  <Td mono>{money(s.value)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="Replies by category">
          {p.replies.length === 0 ? (
            <p className="text-small text-neutral-600">No categorised replies yet.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>Category</Th>
                  <Th>Replies</Th>
                </tr>
              </thead>
              <tbody>
                {p.replies.map((r) => (
                  <tr key={r.category}>
                    <Td mono>{r.category}</Td>
                    <Td mono>{r.count}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </div>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="panel p-5">
      <div className="micro-label">{label}</div>
      <div className={`mt-2 font-mono-data text-h3 ${warn ? "text-primary" : "text-ink"}`}>{value}</div>
    </div>
  );
}

function Breakdown({
  rows,
  head,
  money,
}: {
  rows: PipelineRow[];
  head: string;
  money: (n: number) => string;
}) {
  if (rows.length === 0) return <p className="text-small text-neutral-600">Nothing attributed yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <Th>{head}</Th>
            <Th>Accounts</Th>
            <Th>Deals</Th>
            <Th>Deals per account</Th>
            <Th>Value</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <Td mono>{r.key}</Td>
              <Td mono>{r.accounts}</Td>
              <Td mono>{r.deals}</Td>
              <Td mono>{r.accounts > 0 ? (r.deals / r.accounts).toFixed(2) : "–"}</Td>
              <Td mono>{money(r.value)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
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
