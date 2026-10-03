import fs from "node:fs";
import { paths } from "../paths";
import type { PipelineJson } from "../skills/artifacts";

// Read-only view of research/<slug>/gtm-os/pipeline.json for the /pipeline page.
// Rows are grouped here rather than in the file, so the file stays the flat
// count table `pipeline-pull` writes and the page decides how to cut it.
export interface PipelineRow {
  key: string;
  accounts: number;
  deals: number;
  value: number;
}

export interface PipelineView {
  generated: string;
  crm: string;
  contractCurrent: string;
  totals: PipelineJson["totals"];
  bySegment: PipelineRow[];
  bySignal: PipelineRow[];
  byVersion: PipelineRow[];
  stages: { key: string; deals: number; value: number }[];
  replies: PipelineJson["replies"];
}

function group(p: PipelineJson, pick: (r: { segment: string; source_signal: string; contract_version: string }) => string): PipelineRow[] {
  const m = new Map<string, PipelineRow>();
  const row = (k: string) => {
    if (!m.has(k)) m.set(k, { key: k, accounts: 0, deals: 0, value: 0 });
    return m.get(k)!;
  };
  for (const a of p.accounts) row(pick(a)).accounts += a.count;
  for (const d of p.deals) {
    const r = row(pick(d));
    r.deals += d.count;
    r.value += d.value;
  }
  return [...m.values()].sort((a, b) => b.deals - a.deals || b.accounts - a.accounts);
}

export function loadPipeline(): PipelineView | null {
  if (!fs.existsSync(paths.pipeline)) return null;
  const p = JSON.parse(fs.readFileSync(paths.pipeline, "utf8")) as PipelineJson;
  const stages = new Map<string, { key: string; deals: number; value: number }>();
  for (const d of p.deals) {
    const s = stages.get(d.stage) ?? { key: d.stage, deals: 0, value: 0 };
    s.deals += d.count;
    s.value += d.value;
    stages.set(d.stage, s);
  }
  return {
    generated: p.generated,
    crm: p.crm,
    contractCurrent: p.contract_current,
    totals: p.totals,
    bySegment: group(p, (r) => r.segment),
    bySignal: group(p, (r) => r.source_signal),
    byVersion: group(p, (r) => r.contract_version),
    stages: [...stages.values()].sort((a, b) => b.deals - a.deals),
    replies: [...p.replies].sort((a, b) => b.count - a.count),
  };
}
