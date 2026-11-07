import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@/server/paths";

// The document library, read-only. The team runtime (control-panel/team/documents.ts) is
// the only writer of the registry and the exports; the panel lists them, serves them, and
// drops an edited copy the user sends back into the runtime's inbox, which the runtime reads.
// The registry carries an internal source path per document; nothing here ever shows it.

export const DOCS_DIR = process.env.TEAM_DOCS_DIR ?? path.join(/*turbopackIgnore: true*/ REPO_ROOT, "control-panel", "data", "documents");
export const INBOX = process.env.TEAM_INBOX_DIR ?? path.join(/*turbopackIgnore: true*/ process.env.TEAM_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ REPO_ROOT, "control-panel", "data", "team"), "inbox");
export const UPLOAD_LIMIT = 20 * 1024 * 1024;
export const UPLOAD_KINDS = /\.(docx|md|markdown|txt)$/i;

type Kind = "docx" | "pdf" | "md";
type Status = "draft" | "agreed" | "published" | "rejected";

interface RawVersion {
  v: number;
  at: string;
  status: Status;
  note?: string;
  files: { kind: Kind; name: string; path: string }[];
}

interface RawEntry {
  id: string;
  title: string;
  source: string;
  agent: string;
  area?: string;
  versions: RawVersion[];
}

export interface LibraryVersion {
  v: number;
  at: string;
  status: Exclude<Status, "rejected">;
  note?: string;
  files: { kind: Kind; label: string }[];
}

export interface LibraryDoc {
  id: string;
  title: string;
  area: string;
  /** The agent that owns it, for the area page; never shown. */
  agent: string;
  latest: LibraryVersion;
  earlier: LibraryVersion[];
}

function registry(): Record<string, RawEntry> {
  try {
    return (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ DOCS_DIR, "registry.json"), "utf8")) as { docs?: Record<string, RawEntry> }).docs ?? {};
  } catch {
    return {};
  }
}

const LABEL: Record<Kind, string> = { docx: "Word", pdf: "PDF", md: "Text" };

// The runtime names agents by id; a registry written before it kept display names falls back to a readable id.
function areaOf(e: RawEntry): string {
  return e.area ?? e.agent.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Every document the user has been sent, newest first. A version they turned down is not shown. */
export function library(): LibraryDoc[] {
  const out: LibraryDoc[] = [];
  for (const e of Object.values(registry())) {
    const shown = e.versions
      .filter((v) => v.status !== "rejected")
      .map((v) => ({ v: v.v, at: v.at, status: v.status as LibraryVersion["status"], note: v.note, files: v.files.filter((f) => fs.existsSync(/*turbopackIgnore: true*/ f.path)).map((f) => ({ kind: f.kind, label: LABEL[f.kind] })) }))
      .filter((v) => v.files.length)
      .reverse();
    if (!shown.length) continue;
    out.push({ id: e.id, title: e.title, area: areaOf(e), agent: e.agent, latest: shown[0], earlier: shown.slice(1) });
  }
  return out.sort((a, b) => b.latest.at.localeCompare(a.latest.at));
}

/**
 * One export, found by what the registry says and nothing the request says: the id, the
 * version and the kind pick an entry, and its path must sit inside the library.
 */
export function exportFile(id: string, v: number, kind: string): { path: string; name: string; type: string } | null {
  const e = registry()[id];
  const ver = e?.versions.find((x) => x.v === v && x.status !== "rejected");
  const f = ver?.files.find((x) => x.kind === kind);
  if (!f) return null;
  const root = fs.realpathSync(/*turbopackIgnore: true*/ DOCS_DIR);
  let real: string;
  try {
    real = fs.realpathSync(/*turbopackIgnore: true*/ f.path);
  } catch {
    return null;
  }
  if (!real.startsWith(root + path.sep)) return null;
  const type =
    kind === "docx"
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : kind === "pdf"
        ? "application/pdf"
        : "text/markdown; charset=utf-8";
  return { path: real, name: f.name, type };
}

/** The title of a document, for the upload's acknowledgement. */
export function titleOf(id: string): string | undefined {
  return registry()[id]?.title;
}

/**
 * Drops an upload into the runtime's inbox: the file first, then a sidecar naming it, both
 * by rename, so the runtime never reads half a file. The runtime opens a thread in Slack for it.
 */
export function dropInInbox(name: string, bytes: Buffer, meta: { doc?: string; v?: number; note?: string; email?: string; thread?: string }): void {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const stored = `${stamp}${ext}`;
  const tmpFile = path.join(/*turbopackIgnore: true*/ INBOX, `.${stored}.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmpFile, bytes);
  fs.renameSync(/*turbopackIgnore: true*/ tmpFile, path.join(/*turbopackIgnore: true*/ INBOX, stored));
  const sidecar = { name: path.basename(name), file: stored, doc: meta.doc, v: meta.v, note: meta.note, email: meta.email, thread: meta.thread, at: new Date().toISOString() };
  const tmpSide = path.join(/*turbopackIgnore: true*/ INBOX, `.${stamp}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmpSide, JSON.stringify(sidecar));
  fs.renameSync(/*turbopackIgnore: true*/ tmpSide, path.join(/*turbopackIgnore: true*/ INBOX, `${stamp}.json`));
}
