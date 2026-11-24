import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The library's version line: the same words offered again keep their number, new words get the
 * next one, and a conversation's documents are the ones offered in it, in the order first offered.
 * npm test.
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-documents-"));
process.env.TEAM_DOCS_DIR = path.join(tmp, "documents");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const main = async () => {
  const D = await import("./documents.ts");
  const cwd = path.join(tmp, "repo");
  const dir = path.join(cwd, "research", "acme", "authors", "a", "interviews", "x");
  fs.mkdirSync(dir, { recursive: true });
  const write = (name: string, body: string) => fs.writeFileSync(path.join(dir, name), body);
  const rel = (name: string) => path.relative(cwd, path.join(dir, name));
  const thread = { channel: "@panel", thread: "w1" };
  const other = { channel: "@panel", thread: "w2" };

  check("a tag beside its own link names the source once", D.oneLinkPerSource("x ([A](https://a.io/1)) [A](https://a.io/1) and ([B](https://b.io)) y") === "x ([A](https://a.io/1)) and ([B](https://b.io)) y", D.oneLinkPerSource("x ([A](https://a.io/1)) [A](https://a.io/1) and ([B](https://b.io)) y"));
  check("different sources side by side both stay", D.oneLinkPerSource("([A](https://a.io)) [B](https://b.io)") === "([A](https://a.io)) [B](https://b.io)");

  // A picture written relative to its document is found by the export, wherever the runtime runs from.
  if (await import("node:child_process").then((cp) => ["pandoc", "typst"].every((b) => cp.spawnSync(b, ["--version"]).status === 0))) {
    fs.mkdirSync(path.join(dir, "pics"), { recursive: true });
    // A 1x1 PNG.
    fs.writeFileSync(path.join(dir, "pics", "dot.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
    write("board.md", "# The board\n\n![A dot](pics/dot.png)\n");
    const b = await D.publishDocument({ rel: rel("board.md"), cwd, agent: "brand", ctx: {} });
    check("a document with a relative picture exports to PDF", b.version.files.some((f) => f.kind === "pdf"), JSON.stringify(b.version.files.map((f) => f.kind)));
  }

  // An offer of a generated reader copy is an offer of the saved document it was rendered from.
  write("report.md", "# The report\n\nWords.\n");
  write("report.reader.md", "# The report\n\nWords.\n");
  const r = await D.publishDocument({ rel: rel("report.reader.md"), cwd, agent: "intel", ctx: {} });
  check("a reader copy is offered as its gated source", r.entry.source === rel("report.md") && r.entry.id === D.docIdFor(rel("report.md")), r.entry.source);
  write("lonely.reader.md", "# Alone\n");
  check("a reader copy with no source is left as it is", D.gatedSourceOf(rel("lonely.reader.md"), cwd) === rel("lonely.reader.md"));

  write("edit.md", "# The piece\n\nFirst words.\n");
  const a = await D.publishDocument({ rel: rel("edit.md"), cwd, agent: "content", ctx: {} });
  check("first version is 1", a.version.v === 1 && !a.reused);
  const again = await D.publishDocument({ rel: rel("edit.md"), cwd, agent: "content", ctx: {} });
  check("the same words keep their number", again.version.v === 1 && again.reused === true, JSON.stringify({ v: again.version.v, reused: again.reused }));
  write("edit.md", "# The piece\n\nSecond words.\n");
  const b = await D.publishDocument({ rel: rel("edit.md"), cwd, agent: "content", ctx: {} });
  check("new words get the next number", b.version.v === 2 && !b.reused);
  const renamed = await D.publishDocument({ rel: rel("edit.md"), cwd, agent: "content", ctx: {}, title: "A new name" });
  check("a new title is a new version", renamed.version.v === 3);

  D.setStatus(renamed.entry.id, "rejected", 3);
  const afterReject = await D.publishDocument({ rel: rel("edit.md"), cwd, agent: "content", ctx: {}, title: "A new name" });
  check("a rejected version is never handed back", afterReject.version.v === 4 && !afterReject.reused);

  // What was offered where, and in what order.
  write("dropped.md", "# Dropped points\n\nOne.\n");
  write("draft.md", "# The piece\n\nA working draft.\n");
  const dropped = await D.publishDocument({ rel: rel("dropped.md"), cwd, agent: "content", ctx: {} });
  await D.publishDocument({ rel: rel("draft.md"), cwd, agent: "content", ctx: {} });
  D.noteSentTo(a.entry.id, 1, thread);
  await new Promise((r) => setTimeout(r, 5));
  D.noteSentTo(dropped.entry.id, 1, thread);
  D.noteSentTo(dropped.entry.id, 1, other);
  check("sent is known per version and thread", D.wasSentTo(a.entry.id, 1, thread) && !D.wasSentTo(a.entry.id, 2, thread) && !D.wasSentTo(a.entry.id, 1, other));
  const here = D.sourcesSentTo(thread);
  check("a conversation's documents, first offered first", JSON.stringify(here) === JSON.stringify([rel("edit.md"), rel("dropped.md")]), JSON.stringify(here));
  check("a file never offered is not among them", !here.includes(rel("draft.md")));
  check("another conversation has its own", JSON.stringify(D.sourcesSentTo(other)) === JSON.stringify([rel("dropped.md")]));
  check("no thread, no documents", D.sourcesSentTo({ channel: "@panel" }).length === 0);

  // A finished PDF a run built is the document: kept as it is, one file, versioned by its bytes.
  const pdfBytes = (n: string) => Buffer.from(`%PDF-1.7\n${n}\n%%EOF\n`);
  fs.writeFileSync(path.join(dir, "mood-board.pdf"), pdfBytes("one"));
  check("a PDF is a finished document", D.isFinishedPdf(rel("mood-board.pdf")) && !D.isFinishedPdf(rel("edit.md")) && !D.isFinishedPdf(rel("pic.png")));
  const p1 = await D.publishDocument({ rel: rel("mood-board.pdf"), cwd, agent: "brand", ctx: {}, title: "Mood board", origin: { run: "r1", thread: "@panel|w1" } });
  check("a PDF lands as one pdf file, the bytes it was given", p1.version.files.length === 1 && p1.version.files[0].kind === "pdf" && fs.readFileSync(p1.version.files[0].path).equals(pdfBytes("one")), JSON.stringify(p1.version.files));
  check("its file carries title and version", p1.version.files[0].name === "Mood board, version 1.pdf", p1.version.files[0].name);
  check("a PDF keeps the hash of its bytes", p1.version.sourceHash === D.hashOf(pdfBytes("one")) && p1.version.textHash === p1.version.sourceHash);
  const p1again = await D.publishDocument({ rel: rel("mood-board.pdf"), cwd, agent: "brand", ctx: {}, title: "Mood board" });
  check("the same PDF again keeps its number", !!p1again.reused && p1again.version.v === 1);
  fs.writeFileSync(path.join(dir, "mood-board.pdf"), pdfBytes("two"));
  const p2 = await D.publishDocument({ rel: rel("mood-board.pdf"), cwd, agent: "brand", ctx: {}, origin: { run: "r2", thread: "@panel|w1" } });
  check("a changed PDF is the next version, under the title it had", p2.version.v === 2 && p2.entry.title === "Mood board" && !p2.reused, JSON.stringify(p2.version));
  const untitled = await D.publishDocument({ rel: rel("mood-board.pdf"), cwd, agent: "brand", ctx: {} });
  check("offered again with no title, it is the same document", untitled.entry.id === p1.entry.id && !!untitled.reused);
  fs.writeFileSync(path.join(dir, "ezra-character_board.pdf"), pdfBytes("x"));
  const named = await D.publishDocument({ rel: rel("ezra-character_board.pdf"), cwd, agent: "brand", ctx: {} });
  check("an untitled PDF is named from its file", named.entry.title === "Ezra character board", named.entry.title);
  // Settling compares the bytes as saved: v2 saved as offered is agreed, v1 under it is rejected.
  const settled = await D.settleDrafts({ thread: "@panel|w1" }, { live: () => false, saved: async (_e, ver) => ver.sourceHash === D.hashOf(pdfBytes("two")) });
  const byV = (v: number) => settled.find((s) => s.id === p1.entry.id && s.v === v)?.status;
  check("a PDF saved as offered is agreed, the one before it rejected", byV(2) === "agreed" && byV(1) === "rejected", JSON.stringify(settled));

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed) {
    console.error(`${failed} documents check(s) failed`);
    process.exit(1);
  }
  console.log("documents: ok");
};

void main();
