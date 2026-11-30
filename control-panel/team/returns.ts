import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DATA_DIR } from "./config.ts";
import { docIdOf, findDoc, type DocEntry, type DocVersion } from "./documents.ts";

/**
 * The return path: a document the user edited and sent back, from a Slack thread
 * or the panel's library, turned into what its owning agent needs to merge it.
 *
 * The user never sees a file path or a diff. The agent gets both: which source
 * the document came from, the exact changes against the version the user was
 * sent, and any comments they left in Word, which are instructions rather than
 * text for the document.
 */

const exec = promisify(execFile);

/** Where the panel drops uploads (a file, then a .json sidecar naming it), and where Slack downloads land. */
export const INBOX = process.env.TEAM_INBOX_DIR ?? path.join(DATA_DIR, "inbox");

/** The largest file read back. A Word document of a long strategy is well under this. */
export const RETURN_LIMIT = 20 * 1024 * 1024;

/** What the agent is given of a file it cannot match to a document it sent: its text, this long at most. */
const MAX_ATTACHED = 30_000;
/** A diff longer than this is cut, and the agent told to read the user's copy in full. */
const MAX_DIFF = 40_000;

export type Readable = "docx" | "text";

export function readableKind(name: string): Readable | null {
  if (/\.docx$/i.test(name)) return "docx";
  if (/\.(md|markdown|txt)$/i.test(name)) return "text";
  return null;
}

/** pandoc's Word reader, the same flags for both sides of a diff, so its round-trip noise cancels out. */
async function docxToMarkdown(file: string): Promise<string> {
  const { stdout } = await exec("pandoc", [file, "-f", "docx", "-t", "gfm", "--wrap=none", "--track-changes=accept"], { timeout: 120_000, maxBuffer: 32 * 1024 * 1024 });
  return stdout;
}

/** The comments the user left in Word, as plain sentences with the text they were left on. */
export async function wordComments(file: string): Promise<string[]> {
  let xml: string;
  try {
    ({ stdout: xml } = await exec("unzip", ["-p", file, "word/comments.xml"], { maxBuffer: 8 * 1024 * 1024 }));
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const m of xml.matchAll(/<w:comment\b[^>]*>([\s\S]*?)<\/w:comment>/g)) {
    const text = [...m[1].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join("").trim();
    if (text) out.push(unescapeXml(text));
  }
  return out;
}

function unescapeXml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

export async function hasPandoc(): Promise<boolean> {
  try {
    await exec("pandoc", ["--version"], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/** The text of a returned file, as markdown. Null when it is not a kind the team reads. */
export async function readReturned(file: string, name: string): Promise<string | null> {
  const kind = readableKind(name);
  if (kind === "text") return fs.readFileSync(file, "utf8");
  if (kind === "docx") return docxToMarkdown(file);
  return null;
}

/** A unified diff of two texts, without the file header lines; empty when they are the same. */
export async function diffText(before: string, after: string): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-return-"));
  try {
    const a = path.join(dir, "sent.md");
    const b = path.join(dir, "returned.md");
    // Trailing spaces and blank-line runs are Word's, not the user's.
    const norm = (t: string) => t.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
    fs.writeFileSync(a, norm(before));
    fs.writeFileSync(b, norm(after));
    try {
      await exec("diff", ["-U2", a, b], { maxBuffer: 32 * 1024 * 1024 });
      return "";
    } catch (e) {
      const out = (e as { stdout?: string; code?: number }).stdout ?? "";
      if ((e as { code?: number }).code !== 1) throw e;
      return out.split("\n").filter((l) => !/^(---|\+\+\+) /.test(l)).join("\n").trim();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export type Returned =
  | {
      kind: "matched";
      entry: DocEntry;
      /** The version the user was sent and edited. */
      sent: DocVersion;
      /** The latest version, when the document has moved on since the one the user edited. */
      newer?: DocVersion;
      diff: string;
      comments: string[];
      /** The user's copy in full, as markdown. */
      text: string;
    }
  | { kind: "unmatched"; name: string; text: string }
  | { kind: "unreadable"; name: string; why: "kind" | "converter" | "size" | "failed" };

/**
 * Reads a returned file and matches it to the document it came from. The diff is
 * against the version the user was sent, read back through the same converter,
 * so it shows what they changed and nothing pandoc did.
 */
export async function inspectReturned(file: string, name: string, opts: { thread?: { channel: string; thread?: string }; hint?: { id: string; v?: number } } = {}): Promise<Returned> {
  const kind = readableKind(name);
  if (!kind) return { kind: "unreadable", name, why: "kind" };
  if (fs.statSync(file).size > RETURN_LIMIT) return { kind: "unreadable", name, why: "size" };
  if (kind === "docx" && !(await hasPandoc())) return { kind: "unreadable", name, why: "converter" };
  let text: string;
  try {
    text = (await readReturned(file, name)) ?? "";
  } catch (e) {
    console.error(`[returns] could not read ${name}: ${(e as Error).message.split("\n")[0]}`);
    return { kind: "unreadable", name, why: "failed" };
  }
  // The hint names the document; the file itself says which version it is, which matters when the user
  // edited an older one. The hint's version stands only when the file carries none.
  const found = await docIdOf(file, name, opts.thread);
  const hinted = opts.hint && findDoc(opts.hint.id) ? opts.hint : undefined;
  const match = hinted ? { id: hinted.id, v: found?.id === hinted.id && found.v ? found.v : (hinted.v ?? 0) } : found;
  const entry = match ? findDoc(match.id) : undefined;
  if (!entry) return { kind: "unmatched", name, text: text.slice(0, MAX_ATTACHED) };
  const sent = entry.versions.find((v) => v.v === match!.v) ?? entry.versions.filter((v) => v.status !== "rejected").at(-1) ?? entry.versions.at(-1)!;
  const latest = entry.versions.at(-1)!;
  // Compare like with like: a returned Word file against the Word file sent, read the same way.
  const sentDocx = sent.files.find((f) => f.kind === "docx" && fs.existsSync(f.path));
  const sentMd = sent.files.find((f) => f.kind === "md" && fs.existsSync(f.path));
  let before = "";
  if (kind === "docx" && sentDocx) before = await docxToMarkdown(sentDocx.path);
  else if (sentMd) before = fs.readFileSync(sentMd.path, "utf8");
  const diff = before ? await diffText(before, text) : "";
  const comments = kind === "docx" ? await wordComments(file) : [];
  return { kind: "matched", entry, sent, newer: latest.v > sent.v ? latest : undefined, diff, comments, text };
}

/**
 * The agent's task for a returned document. The agreed-words rule governs it:
 * the user's wording goes into the source as they wrote it, and where that
 * would fail verify (an em dash Word put in, a number with no source), the
 * agent asks rather than rewording.
 */
export function returnTask(r: Extract<Returned, { kind: "matched" }>, words: string): string {
  const diff = r.diff.length > MAX_DIFF ? `${r.diff.slice(0, MAX_DIFF)}\n[the rest of the changes are cut here; read the user's copy below for them]` : r.diff;
  return [
    `The user sent back an edited copy of "${r.entry.title}", version ${r.sent.v}.${words ? ` With it they wrote: "${words}"` : ""}`,
    `Its source is ${r.entry.source}. Their copy was converted from Word to markdown; the changes below are against the version they were sent, read back the same way, so formatting noise is not in them.`,
    r.newer ? `The document has moved on since: version ${r.newer.v} was made after the one they edited. Merge their changes into the source as it is now, and tell them in one line if a change of theirs touches something that has changed since.` : "",
    diff ? `Their changes, as a unified diff (- what they were sent, + what they sent back):\n\n${diff}` : "Their copy reads the same as the version they were sent: there are no changes to the text.",
    r.comments.length ? `They left these comments in Word. Each is an instruction to you, not text for the document:\n${r.comments.map((c) => `- ${c}`).join("\n")}` : "",
    [
      "Carry each change into the source in their exact words: wording the user agreed goes in verbatim, never paraphrased. Keep the source's own structure, tags and ledgers; the reader copy they edited has none of those, so map each change to its place.",
      "If a change cannot go in as written (verify would fail on it, for example an em dash Word put in, or a figure with no source), do not reword it: say which line and why in plain words, and ask what they want.",
      "Then tell the user, in plain words, what you changed, one line per change, and anything you could not carry over. If their message said to save or apply it, call save_changes; otherwise ask whether to save.",
    ].join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What the agent is given of a file it did not send: the file's name and its text. */
export function attachedText(r: Extract<Returned, { kind: "unmatched" }>): string {
  return `The user attached a file, "${r.name}". Its text, converted to markdown:\n\n${r.text}`;
}

/** One upload the panel left in the inbox. */
export interface InboxItem {
  /** The file's name as the user had it. */
  name: string;
  /** The stored file, beside the sidecar. */
  file: string;
  /** The document the user uploaded it against, when they used that document's upload. */
  doc?: string;
  v?: number;
  /** What they wrote with it. */
  note?: string;
  /** Who uploaded it: their panel login, an email. Absent on an upload from before 2026-11-06. */
  email?: string;
  /** The Team page conversation the panel named for it, so the page can open it at once. */
  thread?: string;
  at: string;
}

/**
 * Hands each upload the panel left to `handle`, then moves it to done/, so a
 * restart never handles it twice. The panel writes the file first and the
 * sidecar last, by rename, so a sidecar means the file is whole.
 */
export async function scanInbox(handle: (item: InboxItem, sidecar: string) => Promise<void>, dir = INBOX): Promise<number> {
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return 0;
  }
  let n = 0;
  for (const s of names.sort()) {
    const sidecar = path.join(dir, s);
    let item: InboxItem;
    try {
      item = JSON.parse(fs.readFileSync(sidecar, "utf8")) as InboxItem;
      item.file = path.join(dir, path.basename(item.file));
    } catch {
      continue;
    }
    const done = path.join(dir, "done");
    fs.mkdirSync(done, { recursive: true });
    // Moved before handling: a handler that throws, or a restart mid-run, never repeats the upload.
    const moved = path.join(done, path.basename(item.file));
    try {
      if (fs.existsSync(item.file)) fs.renameSync(item.file, moved);
      fs.renameSync(sidecar, path.join(done, s));
    } catch {
      continue;
    }
    n++;
    await handle({ ...item, file: moved }, s).catch((e) => console.error(`[returns] inbox ${item.name}: ${(e as Error).message}`));
  }
  return n;
}

/** A name safe to store a file under, keeping its extension. */
export function storedName(name: string, prefix: string): string {
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const stem = path.basename(name, path.extname(name)).replace(/[^a-zA-Z0-9 ,._()-]+/g, " ").trim().slice(0, 80) || "file";
  return `${prefix}-${stem}${ext}`;
}
