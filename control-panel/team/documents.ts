import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { REPO_ROOT, SLUG } from "./config.ts";
import { fixMechanical, stripLeaks, type ReaderContext } from "./reader.ts";

/**
 * The document library: every document an agent hands the user, as Word, PDF
 * and plain text, versioned.
 *
 *   control-panel/data/documents/registry.json        one entry per document
 *   control-panel/data/documents/<id>/v<n>/<file>      each version's exports
 *
 * The registry lives in data/, which no sync resets, and is runtime state, not
 * company data: the source of truth is still the gated markdown in the repo,
 * and every export can be made again from it. The panel reads this directory;
 * the runtime alone writes it.
 */

const exec = promisify(execFile);
/** Read on each call, so a trial can point its run at a library of its own before it starts. */
export const docsDir = (): string => process.env.TEAM_DOCS_DIR ?? path.join(REPO_ROOT, "control-panel", "data", "documents");
const REGISTRY = () => path.join(docsDir(), "registry.json");
const DATA_TMP = (): string => {
  const d = path.join(docsDir(), ".tmp");
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const GTM = path.join(REPO_ROOT, ".cline", "shared", "scripts", "gtm.py");

/**
 * draft: sent, nobody has decided on it. agreed: the user approved the change it
 * came with. published: live. rejected: shown on a card the user turned down, or
 * approved and then not saved; the library hides it, and a returned copy of it
 * is matched against the latest live version instead.
 *
 * A version is a draft only while the work that made it is undecided: its run is live, or a
 * conversation it was made or offered in holds unsaved changes. When that work ends it is settled
 * (settleDrafts): agreed when its source as saved matches what was offered, rejected otherwise.
 */
export type DocStatus = "draft" | "agreed" | "published" | "rejected";

export interface DocFile {
  kind: "docx" | "pdf" | "md";
  /** File name the user sees. */
  name: string;
  /** Absolute path on this machine. */
  path: string;
}

export interface DocVersion {
  v: number;
  at: string;
  status: DocStatus;
  /** What changed, in the agent's words, for the user. */
  note?: string;
  files: DocFile[];
  /** The threads this version was sent to ("channel|thread"), so a copy dropped back there is known. */
  sentTo?: string[];
  /** A hash of the source this version was made from, for documents the runtime re-publishes on change. */
  sourceHash?: string;
  /** A hash of the reader text, so the same words offered again keep their version number. */
  textHash?: string;
  /** The run that made it, and the thread that run answered in ("channel|thread"), so its draft ends with them. */
  origin?: { run: string; thread?: string };
}

export interface DocEntry {
  id: string;
  title: string;
  /** The repo path of the gated source. Internal: never shown to the user. */
  source: string;
  agent: string;
  /** The owning agent's display name, for the panel, which reads no roster. */
  area?: string;
  versions: DocVersion[];
}

export interface Registry {
  docs: Record<string, DocEntry>;
}

export function readRegistry(): Registry {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY(), "utf8")) as Registry;
  } catch {
    return { docs: {} };
  }
}

function writeRegistry(r: Registry): void {
  fs.mkdirSync(docsDir(), { recursive: true });
  const tmp = `${REGISTRY()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(r, null, 2));
  fs.renameSync(tmp, REGISTRY());
}

/** A document's id: its source path, made safe. Stable across versions. */
export function docIdFor(source: string): string {
  return source
    .replace(/^research\/[^/]+\//, "")
    .replace(/\.md$/, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 80);
}

export function findDoc(id: string): DocEntry | undefined {
  return readRegistry().docs[id];
}

/** A thread as the registry records it. */
export function threadKey(to: { channel: string; thread?: string }): string {
  return `${to.channel}|${to.thread ?? ""}`;
}

/** Records that a version was sent to a thread, so a copy the user drops back there is matched to it. */
export function noteSentTo(id: string, v: number, to: { channel: string; thread?: string }): void {
  if (!to.thread) return;
  const reg = readRegistry();
  const ver = reg.docs[id]?.versions.find((x) => x.v === v);
  if (!ver) return;
  const k = threadKey(to);
  if (ver.sentTo?.includes(k)) return;
  ver.sentTo = [...(ver.sentTo ?? []), k];
  writeRegistry(reg);
}

/** The versions sent to a thread, latest first. */
export function sentToThread(to: { channel: string; thread?: string }): { id: string; v: number }[] {
  const k = threadKey(to);
  const out: { id: string; v: number; at: string }[] = [];
  for (const d of Object.values(readRegistry().docs ?? {})) for (const ver of d.versions) if (ver.sentTo?.includes(k)) out.push({ id: d.id, v: ver.v, at: ver.at });
  return out.sort((a, b) => b.at.localeCompare(a.at)).map(({ id, v }) => ({ id, v }));
}

/** Whether this version of a document was already offered in a thread. */
export function wasSentTo(id: string, v: number, to: { channel: string; thread?: string }): boolean {
  if (!to.thread) return false;
  return !!findDoc(id)?.versions.find((x) => x.v === v)?.sentTo?.includes(threadKey(to));
}

/**
 * The source paths of the documents offered in a thread, in the order each was first offered there:
 * the documents the person has been working on in that conversation.
 */
export function sourcesSentTo(to: { channel: string; thread?: string }): string[] {
  if (!to.thread) return [];
  const k = threadKey(to);
  const first: { source: string; at: string }[] = [];
  for (const d of Object.values(readRegistry().docs ?? {})) {
    const at = d.versions.filter((x) => x.sentTo?.includes(k)).map((x) => x.at).sort()[0];
    if (at) first.push({ source: d.source, at });
  }
  return first.sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.source);
}

/**
 * The title and version a file name carries. A browser saves a second download as
 * "Title, version 3 (1).docx", and some people rename to "Copy of ...", so both are read past.
 */
export function nameParts(name: string): { title: string; v: number } | null {
  const stem = name.replace(/\.[a-z0-9]+$/i, "").replace(/^copy of\s+/i, "").replace(/\s*(\(\d+\)|-\d+|copy)\s*$/i, "");
  const m = stem.match(/^(.*), version (\d+)/i);
  return m ? { title: m[1].trim(), v: Number(m[2]) } : null;
}

/**
 * The document a returned file came from, in order of what is surest: the thread it
 * was sent to, then the doc id in its Word properties, then its file name.
 */
export async function docIdOf(file: string, name: string, thread?: { channel: string; thread?: string }): Promise<{ id: string; v: number } | null> {
  const parts = nameParts(name);
  if (thread) {
    const sent = sentToThread(thread);
    // Several documents sent to one thread: the file's name says which.
    const named = parts ? sent.find((s) => safeName(findDoc(s.id)?.title ?? "").toLowerCase() === parts.title.toLowerCase()) : undefined;
    if (named) return { id: named.id, v: parts!.v || named.v };
    if (sent.length && new Set(sent.map((s) => s.id)).size === 1) return sent[0];
  }
  const fromName = name.match(/\(([a-z0-9-]+) v(\d+)\)/i);
  if (fromName && findDoc(fromName[1].toLowerCase())) return { id: fromName[1].toLowerCase(), v: Number(fromName[2]) };
  const byTitle = (): { id: string; v: number } | null => {
    if (!parts) return null;
    const hit = Object.values(readRegistry().docs ?? {}).find((d) => safeName(d.title).toLowerCase() === parts.title.toLowerCase());
    return hit ? { id: hit.id, v: parts.v } : null;
  };
  if (!/\.docx$/i.test(name)) return byTitle();
  try {
    const { stdout } = await exec("unzip", ["-p", file, "docProps/core.xml"], { maxBuffer: 1024 * 1024 });
    const m = stdout.match(/doc:([a-z0-9-]+):v(\d+)/i);
    if (m && findDoc(m[1])) return { id: m[1], v: Number(m[2]) };
  } catch {
    /* not a docx we made */
  }
  return byTitle();
}

function codesDefinedIn(md: string): Set<string> {
  const keep = new Set<string>();
  for (const m of md.matchAll(/^\|\s*([OWXA]\d{1,2})\s*\|/gm)) keep.add(m[1]);
  return keep;
}

async function has(bin: string): Promise<boolean> {
  try {
    await exec(bin, ["--version"], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * The reader copy of a gated document: no frontmatter, ledgers, appendices,
 * paths, tags or codes. Never reworded by a model, because a document carries
 * wording the user agreed, and agreed words go in verbatim.
 */
export async function readerMarkdown(absPath: string, cwd: string, ctx: ReaderContext): Promise<string> {
  let body: string;
  try {
    const { stdout } = await exec("uv", ["run", GTM, "render-refs", absPath, "--export"], { cwd, timeout: 120_000, maxBuffer: 32 * 1024 * 1024 });
    body = stdout;
  } catch {
    body = fs.readFileSync(absPath, "utf8");
  }
  const own = { ...ctx, keepCodes: codesDefinedIn(body) };
  return stripLeaks(fixMechanical(body, own), own) + "\n";
}

function titleOf(md: string, fallback: string): string {
  const h = md.match(/^#\s+(.+)$/m);
  return (h?.[1] ?? fallback).replace(/[*_`]/g, "").trim();
}

export function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
}

/**
 * Export one document and record it as a new version. `rel` is the source's
 * repo path and `cwd` the tree it is read from (a run's worktree, or the
 * shared checkout). Missing pandoc or typst degrades to fewer formats, never
 * to no document.
 */
/** The typst rules every PDF export carries. */
const EXPORT_STYLE = path.join(import.meta.dirname, "export-style.typ");

/**
 * One link per source. A source tag written beside its own link ("[S3] [Name](url)") renders as the
 * link twice; the bare copy is dropped when the same URL sits right beside it in brackets, as every source renders.
 */
export function oneLinkPerSource(md: string): string {
  const link = String.raw`\[([^\]\n]+)\]\((\S+?)\)`;
  return md
    .replace(new RegExp(String.raw`(\(${link}\))\s+${link}`, "g"), (all, kept, _a, u1, _b, u2) => (u1 === u2 ? kept : all))
    .replace(new RegExp(String.raw`${link}\s+(\(${link}\))`, "g"), (all, _a, u1, kept, _b, u2) => (u1 === u2 ? kept : all));
}

/** The saved document a generated reader copy was rendered from, or the path itself. */
export function gatedSourceOf(rel: string, cwd: string): string {
  if (!rel.endsWith(".reader.md")) return rel;
  const gated = rel.slice(0, -".reader.md".length) + ".md";
  return fs.existsSync(path.join(cwd, gated)) ? gated : rel;
}

export async function publishDocument(opts: {
  rel: string;
  cwd: string;
  agent: string;
  /** The agent's display name, kept for the panel. */
  area?: string;
  ctx: ReaderContext;
  title?: string;
  note?: string;
  status?: DocStatus;
  sourceHash?: string;
  origin?: { run: string; thread?: string };
}): Promise<{ entry: DocEntry; version: DocVersion; reused?: boolean }> {
  // A reader copy (`X.reader.md`) is generated and never saved, so a version made from it could never
  // be agreed and would vanish once the work ended. Its gated source is the document: the export renders
  // the same named links from it.
  const gated = gatedSourceOf(opts.rel, opts.cwd);
  if (gated !== opts.rel) opts = { ...opts, rel: gated, sourceHash: undefined };
  const abs = path.join(opts.cwd, opts.rel);
  if (!fs.existsSync(abs)) throw new Error(`no such document: ${opts.rel}`);
  if (isFinishedPdf(opts.rel)) return publishFinished(opts, abs);
  const sourceHash = opts.sourceHash ?? hashOf(fs.readFileSync(abs));
  const md = oneLinkPerSource(await readerMarkdown(abs, opts.cwd, opts.ctx));
  const id = docIdFor(opts.rel);
  const reg = readRegistry();
  const prior = reg.docs[id];
  const title = opts.title?.trim() || prior?.title || titleOf(md, path.basename(opts.rel, ".md"));
  const textHash = crypto.createHash("sha256").update(md).digest("hex").slice(0, 16);
  // The same words under the same title are the version the person already has, not a new one.
  const last = prior?.versions.at(-1);
  if (prior && last && last.status !== "rejected" && last.textHash === textHash && prior.title === title && last.files.every((f) => fs.existsSync(f.path))) {
    // A draft offered again belongs to the work offering it now, so it ends with that work.
    if (last.status === "draft" && opts.origin && JSON.stringify(last.origin) !== JSON.stringify(opts.origin)) {
      last.origin = opts.origin;
      writeRegistry(reg);
    }
    return { entry: prior, version: last, reused: true };
  }
  const v = (last?.v ?? 0) + 1;
  const dir = path.join(docsDir(), id, `v${v}`);
  fs.mkdirSync(dir, { recursive: true });
  // The name the user sees carries the title and version only; the id the return path
  // needs is in the Word file's properties (subject), and the title finds it otherwise.
  const base = `${safeName(title)}, version ${v}`;
  const files: DocFile[] = [];

  const mdPath = path.join(dir, `${base}.md`);
  fs.writeFileSync(mdPath, md);
  if (await has("pandoc")) {
    const meta = ["--metadata", `title=${title}`, "--metadata", `subject=doc:${id}:v${v}`];
    // The H1 becomes the title block; drop it from the body so it does not print twice.
    const bodyOnly = md.replace(/^#\s+.+\n+/, "");
    const src = path.join(dir, ".body.md");
    fs.writeFileSync(src, bodyOnly);
    const docx = path.join(dir, `${base}.docx`);
    // An image is written relative to the document, so pandoc runs from the document's own folder.
    const at = path.dirname(abs);
    try {
      await exec("pandoc", [src, "-f", "gfm", "-t", "docx", `--resource-path=${at}`, "-o", docx, ...meta], { timeout: 120_000, cwd: at });
      files.push({ kind: "docx", name: path.basename(docx), path: docx });
    } catch (e) {
      console.error(`[documents] docx export failed for ${id}: ${(e as Error).message.split("\n")[0]}`);
    }
    if (await has("typst")) {
      const pdf = path.join(dir, `${base}.pdf`);
      try {
        // typst's bundled font, so a server with no fonts installed still renders.
        // export-style.typ lets a long table run across pages: pandoc's own wraps each table in a
        // figure, which never breaks, so a table taller than the page printed over itself.
        await exec("pandoc", [src, "-f", "gfm", "--pdf-engine=typst", "-V", "mainfont=Libertinus Serif", "-V", "margin.x=2cm", "-V", "margin.y=2cm", `--include-in-header=${EXPORT_STYLE}`, `--resource-path=${at}`, "-o", pdf, ...meta], { timeout: 180_000, cwd: at });
        files.push({ kind: "pdf", name: path.basename(pdf), path: pdf });
      } catch (e) {
        console.error(`[documents] pdf export failed for ${id}: ${(e as Error).message.split("\n")[0]}`);
      }
    }
    fs.rmSync(src, { force: true });
  }
  files.push({ kind: "md", name: path.basename(mdPath), path: mdPath });

  const version: DocVersion = { v, at: new Date().toISOString(), status: opts.status ?? "draft", note: opts.note, files, textHash, sourceHash, ...(opts.origin ? { origin: opts.origin } : {}) };
  const entry: DocEntry = prior
    ? { ...prior, title, agent: opts.agent, area: opts.area ?? prior.area, versions: [...prior.versions, version] }
    : { id, title, source: opts.rel, agent: opts.agent, area: opts.area, versions: [version] };
  reg.docs[id] = entry;
  writeRegistry(reg);
  return { entry, version };
}

/**
 * A PDF a run built itself (a board of pictures, a laid-out report) is the document, not a source to
 * export. Without this it went out as a plain held file, which the library never listed and the outbox
 * prunes after 30 days. Word stays out: a returned Word copy is diffed into its source, and a Word
 * source cannot take the edit (returns.ts).
 */
export function isFinishedPdf(rel: string): boolean {
  return /\.pdf$/i.test(rel);
}

/**
 * A finished PDF as a library version: copied as it is, with no reader pass (there is no text to
 * clean) and no export. Its bytes' hash is both hashes, so the same file offered again keeps its
 * number and settleDrafts compares the bytes as saved.
 */
function publishFinished(
  opts: Parameters<typeof publishDocument>[0],
  abs: string,
): { entry: DocEntry; version: DocVersion; reused?: boolean } {
  const hash = hashOf(fs.readFileSync(abs));
  const id = docIdFor(opts.rel);
  const reg = readRegistry();
  const prior = reg.docs[id];
  const stem = path.basename(opts.rel).replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
  const title = opts.title?.trim() || prior?.title || stem.charAt(0).toUpperCase() + stem.slice(1);
  const last = prior?.versions.at(-1);
  if (prior && last && last.status !== "rejected" && last.textHash === hash && prior.title === title && last.files.every((f) => fs.existsSync(f.path))) {
    if (last.status === "draft" && opts.origin && JSON.stringify(last.origin) !== JSON.stringify(opts.origin)) {
      last.origin = opts.origin;
      writeRegistry(reg);
    }
    return { entry: prior, version: last, reused: true };
  }
  const v = (last?.v ?? 0) + 1;
  const dir = path.join(docsDir(), id, `v${v}`);
  fs.mkdirSync(dir, { recursive: true });
  const pdf = path.join(dir, `${safeName(title)}, version ${v}.pdf`);
  fs.copyFileSync(abs, pdf);
  const version: DocVersion = {
    v,
    at: new Date().toISOString(),
    status: opts.status ?? "draft",
    note: opts.note,
    files: [{ kind: "pdf", name: path.basename(pdf), path: pdf }],
    textHash: hash,
    sourceHash: hash,
    ...(opts.origin ? { origin: opts.origin } : {}),
  };
  const entry: DocEntry = prior
    ? { ...prior, title, agent: opts.agent, area: opts.area ?? prior.area, versions: [...prior.versions, version] }
    : { id, title, source: opts.rel, agent: opts.agent, area: opts.area, versions: [version] };
  reg.docs[id] = entry;
  writeRegistry(reg);
  return { entry, version };
}

/** The hash a version keeps of the source it was made from, compared with the source as saved. */
export function hashOf(bytes: Buffer | string): string {
  return crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

/**
 * Mark a version agreed, published or rejected, as the user decided. An agreed version replaces
 * every earlier draft of the same document, which is rejected with it.
 */
export function setStatus(id: string, status: DocStatus, v?: number): void {
  const reg = readRegistry();
  const e = reg.docs[id];
  if (!e) return;
  const ver = v ? e.versions.find((x) => x.v === v) : e.versions.at(-1);
  if (ver) ver.status = status;
  if (ver && status === "agreed") for (const x of e.versions) if (x.v < ver.v && x.status === "draft") x.status = "rejected";
  writeRegistry(reg);
}

/** Rejects a version only while it is still a draft, so turning down a card never hides a version already agreed. */
export function rejectDraft(id: string, v: number): void {
  const reg = readRegistry();
  const ver = reg.docs[id]?.versions.find((x) => x.v === v);
  if (ver?.status !== "draft") return;
  ver.status = "rejected";
  writeRegistry(reg);
}

/**
 * Answers, for settleDrafts, whether a version's source as saved on `branch` still reads as it did:
 * by the source's bytes when the version kept their hash, and otherwise (versions made before it
 * did) by the reader text, when `ctx` is given. Plumbing only: nothing is checked out. null when
 * it cannot tell, so the draft is left alone.
 */
export async function savedOn(branch: string, ctx?: ReaderContext): Promise<(e: DocEntry, ver: DocVersion) => Promise<boolean | null>> {
  try {
    await exec("git", ["rev-parse", "--verify", "--quiet", `${branch}^{commit}`], { cwd: REPO_ROOT });
  } catch {
    return async () => null;
  }
  const shown = new Map<string, Buffer | null>();
  const show = async (source: string): Promise<Buffer | null> => {
    if (!shown.has(source)) {
      try {
        const { stdout } = await exec("git", ["show", `${branch}:${source}`], { cwd: REPO_ROOT, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
        shown.set(source, stdout as unknown as Buffer);
      } catch {
        shown.set(source, null);
      }
    }
    return shown.get(source)!;
  };
  const read = new Map<string, string>();
  return async (e, ver) => {
    const bytes = await show(e.source);
    if (!bytes) return false;
    if (ver.sourceHash) return hashOf(bytes) === ver.sourceHash;
    if (!ver.textHash || !ctx) return null;
    if (!read.has(e.source)) {
      const tmp = fs.mkdtempSync(path.join(DATA_TMP(), "saved-"));
      try {
        const abs = path.join(tmp, path.basename(e.source));
        fs.writeFileSync(abs, bytes);
        read.set(e.source, crypto.createHash("sha256").update(await readerMarkdown(abs, REPO_ROOT, ctx)).digest("hex").slice(0, 16));
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
    return read.get(e.source) === ver.textHash;
  };
}

/** The threads a version belongs to: the one its run answered in and every one it was offered in. */
export function threadsOf(ver: DocVersion): string[] {
  return [...new Set([...(ver.origin?.thread ? [ver.origin.thread] : []), ...(ver.sentTo ?? [])])];
}

/** The titles of the drafts made or offered in a thread: what a delete or a drop there would throw away. */
export function draftsIn(to: { channel: string; thread?: string }): string[] {
  if (!to.thread) return [];
  const k = threadKey(to);
  return Object.values(readRegistry().docs ?? {})
    .filter((d) => d.versions.some((v) => v.status === "draft" && threadsOf(v).includes(k)))
    .map((d) => d.title);
}

export interface Settled {
  id: string;
  title: string;
  v: number;
  status: "agreed" | "rejected";
}

/**
 * Ends the drafts whose work is over. Each draft that matches (by its run, its thread, or every one
 * when `match` is empty) and that `live` does not hold becomes agreed when the source as saved still
 * reads as it did, and rejected otherwise. `saved` answers that per version: true, false, or null for
 * "cannot tell", which leaves the draft as it is. Newest first, so one agreed version rejects the drafts
 * older than it. With `dryRun` nothing is written. Returns what changed.
 */
export async function settleDrafts(
  match: { run?: string; thread?: string },
  opts: { live: (ver: DocVersion) => boolean; saved: (entry: DocEntry, ver: DocVersion) => Promise<boolean | null>; dryRun?: boolean },
): Promise<Settled[]> {
  const reg = readRegistry();
  const out: Settled[] = [];
  const any = !match.run && !match.thread;
  for (const e of Object.values(reg.docs ?? {})) {
    let agreedAbove = false;
    for (const ver of [...e.versions].sort((a, b) => b.v - a.v)) {
      if (ver.status === "agreed" || ver.status === "published") agreedAbove = true;
      if (ver.status !== "draft") continue;
      const mine = any || (match.run !== undefined && ver.origin?.run === match.run) || (match.thread !== undefined && threadsOf(ver).includes(match.thread));
      if (!mine || opts.live(ver)) continue;
      const saved = agreedAbove ? false : await opts.saved(e, ver);
      if (saved === null) continue;
      const status = saved ? "agreed" : "rejected";
      if (saved) agreedAbove = true;
      out.push({ id: e.id, title: e.title, v: ver.v, status });
    }
  }
  if (!out.length || opts.dryRun) return out;
  // Written against a fresh read, so a version published while `saved` ran is not lost.
  const now = readRegistry();
  for (const s of out) {
    const ver = now.docs[s.id]?.versions.find((x) => x.v === s.v);
    if (ver?.status === "draft") ver.status = s.status;
  }
  writeRegistry(now);
  return out;
}

/**
 * Documents the user agreed outside a run, kept in the library as the source changes.
 * The campaign plan is the one today: the Performance page links to it, and it changes only
 * at a review the user takes part in, so each new version arrives already agreed.
 */
const STANDING: { rel: () => string; agent: string; area: string; title: string; note: string }[] = [
  {
    rel: () => path.join("research", SLUG, "campaigns", "plan.md"),
    agent: "campaigns",
    area: "Campaigns",
    title: "Campaign plan",
    note: "The plan as agreed, with any changes from the latest review.",
  },
];

/** Publish each standing document whose source changed since its last version. Returns the titles published. */
export async function publishStanding(ctx: ReaderContext, cwd = REPO_ROOT): Promise<string[]> {
  const done: string[] = [];
  for (const d of STANDING) {
    const rel = d.rel();
    const abs = path.join(cwd, rel);
    if (!fs.existsSync(abs)) continue;
    const hash = hashOf(fs.readFileSync(abs));
    if (readRegistry().docs[docIdFor(rel)]?.versions.at(-1)?.sourceHash === hash) continue;
    try {
      await publishDocument({ rel, cwd, agent: d.agent, area: d.area, ctx, title: d.title, note: d.note, status: "agreed", sourceHash: hash });
      done.push(d.title);
    } catch (e) {
      console.error(`[documents] ${rel}: ${(e as Error).message}`);
    }
  }
  return done;
}
