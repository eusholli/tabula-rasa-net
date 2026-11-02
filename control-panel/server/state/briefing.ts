import fs from "node:fs";
import path from "node:path";
import { paths } from "../paths";
import type { BriefingAction, BriefingStatusRow, BriefingSummary } from "@/lib/types";

// Deterministic parser for the cmo skill's dated briefings
// (research/<slug>/cmo/<date>.md). The section contract comes from
// .cline/skills/cmo/SKILL.md Phase 4: a status table, a what-changed section,
// a recommended-actions table (owner, cost, kill criterion), recorded user
// decisions, and a deferred section. The executive summary shown in the panel
// is parsed from the artifact, never generated: the panel makes no LLM calls.

export type BriefingBlock =
  | { type: "para"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "table"; header: string[]; rows: string[][] };

export interface BriefingSection {
  heading: string;
  blocks: BriefingBlock[];
}

export interface Briefing {
  date: string; // YYYY-MM-DD, from the filename
  title: string; // from the top-level # heading
  file: string; // absolute path of the source file
  intro: BriefingBlock[]; // blocks before the first ## section
  sections: BriefingSection[];
  // Typed extracts for the executive summary:
  statusRows: BriefingStatusRow[];
  changed: string[];
  actions: BriefingAction[];
  decisions: string[];
  deferred: string[];
  rawMarkdown: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Newest first.
export function listBriefings(): string[] {
  if (!fs.existsSync(paths.cmoDir)) return [];
  return fs
    .readdirSync(paths.cmoDir)
    .filter((f) => f.endsWith(".md") && DATE_RE.test(f.slice(0, -3)))
    .map((f) => f.slice(0, -3))
    .sort()
    .reverse();
}

// Defaults to the newest briefing. An unknown or malformed date returns null
// (the page turns that into a 404), never an arbitrary file read.
export function loadBriefing(date?: string): Briefing | null {
  const dates = listBriefings();
  if (dates.length === 0) return null;
  const d = date ?? dates[0];
  if (!dates.includes(d)) return null;
  const file = path.join(paths.cmoDir, `${d}.md`);
  return parseBriefing(fs.readFileSync(file, "utf8"), d, file);
}

// Compact shape for the dashboard payload (the overview summary section).
export function briefingSummary(): BriefingSummary | null {
  const b = loadBriefing();
  if (!b) return null;
  return {
    date: b.date,
    title: b.title,
    statusRows: b.statusRows,
    actions: b.actions,
    flagCounts: flagCountsOf(b.statusRows),
  };
}

export function flagCountsOf(rows: BriefingStatusRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const f = r.flag || "unknown";
    counts[f] = (counts[f] ?? 0) + 1;
  }
  return counts;
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

const SEPARATOR_CELL = /^:?-{2,}:?$/;

// Block-level markdown subset: tables, bullet lists (with indented
// continuation lines), and paragraphs. Anything else becomes a paragraph.
function parseBlocks(lines: string[]): BriefingBlock[] {
  const blocks: BriefingBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    // A heading inside a block run (#, ###, ...) must be consumed here: the
    // paragraph loop below stops at "#" without advancing, so an unhandled
    // heading line spun this loop forever and froze the whole server.
    if (line.startsWith("#")) {
      const text = line.replace(/^#+\s*/, "").trim();
      if (text) blocks.push({ type: "para", text });
      i += 1;
      continue;
    }
    if (line.trimStart().startsWith("|")) {
      const raw: string[][] = [];
      while (i < lines.length && lines[i].trimStart().startsWith("|")) {
        raw.push(splitRow(lines[i]));
        i += 1;
      }
      const header = raw[0] ?? [];
      const rows = raw.slice(1).filter((r) => !r.every((c) => SEPARATOR_CELL.test(c)));
      blocks.push({ type: "table", header, rows });
      continue;
    }
    if (/^- /.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        if (/^- /.test(lines[i])) {
          items.push(lines[i].replace(/^- /, "").trim());
          i += 1;
        } else if (/^\s+\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
        } else break;
      }
      blocks.push({ type: "bullets", items });
      continue;
    }
    const parts: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trimStart().startsWith("|") &&
      !/^- /.test(lines[i]) &&
      !lines[i].startsWith("#")
    ) {
      parts.push(lines[i].trim());
      i += 1;
    }
    if (parts.length > 0) blocks.push({ type: "para", text: parts.join(" ") });
  }
  return blocks;
}

function colIndex(header: string[], name: string): number {
  return header.findIndex((h) => h.toLowerCase().includes(name));
}

function cell(row: string[], i: number): string {
  return i >= 0 && i < row.length ? row[i] : "";
}

function parseBriefing(raw: string, date: string, file: string): Briefing {
  const lines = raw.split("\n");
  let idx = 0;
  // Skip a leading YAML frontmatter block; the cmo skill writes one.
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) idx = end + 1;
  }
  let title = `CMO Briefing ${date}`;
  let titleSeen = false;
  const introLines: string[] = [];
  const sections: BriefingSection[] = [];
  let cur: { heading: string; lines: string[] } | null = null;
  for (let i = idx; i < lines.length; i++) {
    const l = lines[i];
    if (!cur && !titleSeen && l.startsWith("# ")) {
      title = l.replace(/^# /, "").trim();
      titleSeen = true;
    } else if (l.startsWith("## ")) {
      if (cur) sections.push({ heading: cur.heading, blocks: parseBlocks(cur.lines) });
      cur = { heading: l.replace(/^## /, "").trim(), lines: [] };
    } else if (cur) {
      cur.lines.push(l);
    } else {
      introLines.push(l);
    }
  }
  if (cur) sections.push({ heading: cur.heading, blocks: parseBlocks(cur.lines) });

  const findSection = (re: RegExp) => sections.find((s) => re.test(s.heading));
  const firstTable = (s: BriefingSection | undefined) =>
    s?.blocks.find((b): b is Extract<BriefingBlock, { type: "table" }> => b.type === "table");
  const bulletsOf = (s: BriefingSection | undefined): string[] =>
    (s?.blocks ?? []).flatMap((b) => (b.type === "bullets" ? b.items : []));

  const statusRows: BriefingStatusRow[] = [];
  const statusTable = firstTable(findSection(/status/i));
  if (statusTable) {
    const [cm, cv, ct, cf] = ["metric", "value", "target", "flag"].map((n) =>
      colIndex(statusTable.header, n),
    );
    for (const r of statusTable.rows) {
      statusRows.push({
        metric: cell(r, cm),
        value: cell(r, cv),
        target: cell(r, ct),
        flag: cell(r, cf).toLowerCase(),
      });
    }
  }

  const actions: BriefingAction[] = [];
  const actionSection = findSection(/actions/i);
  const actionTable = firstTable(actionSection);
  if (actionTable) {
    const ca = colIndex(actionTable.header, "action");
    const co = colIndex(actionTable.header, "owner");
    const cc = colIndex(actionTable.header, "cost");
    const ck = colIndex(actionTable.header, "kill");
    actionTable.rows.forEach((r, i) => {
      actions.push({
        n: cell(r, 0) || String(i + 1),
        action: cell(r, ca >= 0 ? ca : 1),
        owner: cell(r, co),
        cost: cell(r, cc),
        kill: cell(r, ck),
      });
    });
  }

  const decisions: string[] = [];
  if (actionSection) {
    const di = actionSection.blocks.findIndex(
      (b) => b.type === "para" && /user decisions/i.test(b.text),
    );
    if (di >= 0) {
      const bl = actionSection.blocks.slice(di + 1).find((b) => b.type === "bullets");
      if (bl && bl.type === "bullets") decisions.push(...bl.items);
    }
  }
  decisions.push(...bulletsOf(findSection(/decisions/i)));

  return {
    date,
    title,
    file,
    intro: parseBlocks(introLines),
    sections,
    statusRows,
    changed: bulletsOf(findSection(/what changed/i)),
    actions,
    decisions,
    deferred: bulletsOf(findSection(/deferred/i)),
    rawMarkdown: raw,
  };
}

