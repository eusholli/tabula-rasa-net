/**
 * Where the paid route's money goes, read from the run log and the session transcripts.
 *
 *   npm run spend-report -- [--days 7] [--projects ~/.claude/projects] [--all-sessions]
 *
 * The run log gives cost by day, agent and route, and the compactions. The transcripts give what
 * the run log cannot: how much of each run's first call came from cache, and what each reply that
 * came after the cache expired wrote again. Those two are what idle compaction (compact.ts) and the
 * stable system prompt (runner.ts, runLead) exist to cut, so this is how both are judged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readRuns, type RunRecord } from "./state.ts";

const CACHE_MS = 5 * 60_000;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const days = Number(arg("days", "7"));
const since = Date.now() - days * 86_400_000;
const projects = arg("projects", path.join(os.homedir(), ".claude", "projects")).replace(/^~/, os.homedir());

const everyProject = process.argv.includes("--all-sessions");
const usd = (n: number) => `$${n.toFixed(2)}`;
const k = (n: number) => `${Math.round(n / 1000)}K`;

function table(title: string, rows: [string, number, number][]): void {
  console.log(`\n${title}`);
  for (const [name, runs, cost] of rows.sort((a, b) => b[2] - a[2])) console.log(`  ${name.padEnd(28)} ${String(runs).padStart(5)} runs  ${usd(cost).padStart(9)}`);
}

function group(runs: RunRecord[], by: (r: RunRecord) => string): [string, number, number][] {
  const m = new Map<string, [number, number]>();
  for (const r of runs) {
    const g = m.get(by(r)) ?? [0, 0];
    m.set(by(r), [g[0] + 1, g[1] + (r.costUsd ?? 0)]);
  }
  return [...m].map(([name, [n, c]]) => [name, n, c]);
}

// The run log: one finished row per run carries its cost.
const ended = readRuns(since).filter((r) => r.status !== "started" && typeof r.costUsd === "number");
const paid = ended.filter((r) => r.credential === "api");
console.log(`Last ${days} days: ${ended.length} runs, ${paid.length} on the paid route, ${usd(paid.reduce((s, r) => s + (r.costUsd ?? 0), 0))} paid.`);
table("By day (paid)", group(paid, (r) => r.at.slice(0, 10)));
table("By agent (paid)", group(paid, (r) => r.agent));
table("By route", group(ended, (r) => (r.credential === "api" ? `${r.provider ?? "api"}${r.backup ? " (backup)" : ""}` : "subscription")));

const compactions = ended.filter((r) => r.task.startsWith("compact conversation"));
console.log(`\nIdle compactions: ${compactions.length}, costing ${usd(compactions.reduce((s, r) => s + (r.costUsd ?? 0), 0))}`);
for (const r of compactions) console.log(`  ${r.at.slice(0, 16)} ${r.agent.padEnd(18)} ${r.status.padEnd(8)} ${r.detail ?? ""}`);

// The transcripts: each model call's usage, once per message id (a streamed message repeats it).
interface Call {
  at: number;
  read: number;
  write: number;
  input: number;
}
interface Transcript {
  file: string;
  calls: Call[];
  compacts: number;
}

function readTranscript(file: string): Transcript {
  const seen = new Set<string>();
  const calls: Call[] = [];
  let compacts = 0;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line) continue;
    let e: { type?: string; subtype?: string; isSidechain?: boolean; timestamp?: string; message?: { id?: string; usage?: Record<string, number> } };
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "system" && e.subtype === "compact_boundary") compacts++;
    // Subagent calls have their own caches; the main thread's are the ones a resume rewrites.
    if (e.type !== "assistant" || e.isSidechain || !e.message?.usage || !e.timestamp) continue;
    const id = e.message.id;
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const u = e.message.usage;
    calls.push({ at: Date.parse(e.timestamp), read: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0, input: u.input_tokens ?? 0 });
  }
  return { file, calls: calls.sort((a, b) => a.at - b.at), compacts };
}

const files = fs.existsSync(projects)
  ? fs.readdirSync(projects).flatMap((d) => {
      const dir = path.join(projects, d);
      // The team's sessions run in its worktrees; a person's own Claude Code sessions do not count unless asked for.
      if (!fs.statSync(dir).isDirectory() || (!everyProject && !d.includes("worktrees"))) return [];
      return fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).map((f) => path.join(dir, f));
    })
  : [];
const transcripts = files.filter((f) => fs.statSync(f).mtimeMs >= since).map(readTranscript).filter((t) => t.calls.length);

if (!transcripts.length) {
  console.log(`\nNo session transcripts under ${projects} in the last ${days} days.`);
  process.exit(0);
}

const all = transcripts.flatMap((t) => t.calls);
const reads = all.reduce((s, c) => s + c.read, 0);
const writes = all.reduce((s, c) => s + c.write, 0);
const inputs = all.reduce((s, c) => s + c.input, 0);
console.log(`\nTranscripts: ${transcripts.length} sessions, ${all.length} main-thread calls`);
console.log(`  cache reads ${k(reads)}, cache writes ${k(writes)}, uncached input ${k(inputs)} (${((100 * reads) / (reads + writes + inputs || 1)).toFixed(1)}% read)`);

// First calls: what a new run found in cache. A stable system prompt raises the read share.
const firsts = transcripts.map((t) => t.calls[0]);
const fr = firsts.reduce((s, c) => s + c.read, 0);
const fw = firsts.reduce((s, c) => s + c.write, 0);
console.log(`\nFirst calls: ${firsts.length}, average ${k(fr / firsts.length)} read and ${k(fw / firsts.length)} written`);

// Cold resumes: a call more than five minutes after the one before it, in the same session.
const cold = transcripts.flatMap((t) =>
  t.calls.slice(1).flatMap((c, i) => (c.at - t.calls[i].at > CACHE_MS ? [{ file: path.basename(t.file), gapMin: (c.at - t.calls[i].at) / 60_000, write: c.write }] : [])),
);
const coldWrite = cold.reduce((s, c) => s + c.write, 0);
console.log(`\nCold resumes: ${cold.length}, writing ${k(coldWrite)} in all (${((100 * coldWrite) / (writes || 1)).toFixed(0)}% of cache writes)`);
for (const c of cold.sort((a, b) => b.write - a.write).slice(0, 15)) console.log(`  ${k(c.write).padStart(6)} after ${c.gapMin.toFixed(0).padStart(4)} min  ${c.file}`);
console.log(`\nCompactions in transcripts: ${transcripts.reduce((s, t) => s + t.compacts, 0)}`);
