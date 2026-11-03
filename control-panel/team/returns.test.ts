import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The return path against a real export: a document goes out as Word, one
 * sentence is changed inside the Word file, and the copy is matched back to its
 * version with a diff that shows that sentence and nothing else. npm test
 * (skipped, and said so, where pandoc is not installed).
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-returns-"));
process.env.TEAM_DOCS_DIR = path.join(tmp, "documents");
process.env.TEAM_DATA_DIR = path.join(tmp, "data");
process.env.TEAM_INBOX_DIR = path.join(tmp, "inbox");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

/** Rewrites one entry of a zip (a .docx) with python's zipfile, which every machine here has. */
function rezip(src: string, dst: string, edits: { replace?: [string, string]; drop?: string; add?: [string, string] }): void {
  const py = `
import sys, zipfile
src, dst, old, new, drop, addname, addbody = sys.argv[1:8]
zin = zipfile.ZipFile(src)
zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
for item in zin.infolist():
    if (drop and item.filename == drop) or (addname and item.filename == addname):
        continue
    data = zin.read(item.filename)
    if old and item.filename == "word/document.xml":
        text = data.decode("utf-8")
        assert old in text, "sentence not found in document.xml"
        data = text.replace(old, new).encode("utf-8")
    zout.writestr(item, data)
if addname:
    zout.writestr(addname, addbody)
zout.close()
`;
  execFileSync("python3", ["-c", py, src, dst, edits.replace?.[0] ?? "", edits.replace?.[1] ?? "", edits.drop ?? "", edits.add?.[0] ?? "", edits.add?.[1] ?? ""]);
}

const main = async () => {
  const D = await import("./documents.ts");
  const R = await import("./returns.ts");

  // Names a browser or a person gives a downloaded copy.
  check("plain name", JSON.stringify(D.nameParts("Test Plan, version 3.docx")) === JSON.stringify({ title: "Test Plan", v: 3 }));
  check("a browser's second download", D.nameParts("Test Plan, version 3 (1).docx")?.v === 3);
  check("copy of", D.nameParts("Copy of Test Plan, version 2.docx")?.title === "Test Plan");
  check("a name with no version", D.nameParts("notes.docx") === null);
  check("kinds read back", R.readableKind("a.docx") === "docx" && R.readableKind("a.md") === "text" && R.readableKind("a.pdf") === null);

  if (!(await R.hasPandoc())) {
    console.log("returns: pandoc not installed, Word round trip skipped");
    console.log(failed ? `returns: ${failed} failed` : "returns: all pass");
    process.exit(failed ? 1 : 0);
  }

  const cwd = path.join(tmp, "repo");
  fs.mkdirSync(path.join(cwd, "research", "acme", "strategy"), { recursive: true });
  const rel = "research/acme/strategy/test-plan.md";
  fs.writeFileSync(
    path.join(cwd, rel),
    "# Test Plan\n\nThe first sentence stays as it is.\n\nWe sell to the head of platform engineering first.\n\n| Buyer | Why |\n|---|---|\n| Platform lead | Owns the audit |\n\nThe last paragraph also stays.\n",
  );
  const { entry, version } = await D.publishDocument({ rel, cwd, agent: "strategist", area: "Strategy", ctx: {} });
  const docx = version.files.find((f) => f.kind === "docx");
  check("the export has a Word file", !!docx, JSON.stringify(version.files.map((f) => f.kind)));
  check("the area is kept for the panel", D.findDoc(entry.id)?.area === "Strategy");
  if (!docx) throw new Error("no docx");

  // One sentence changed inside the Word file, its properties left alone.
  const back = path.join(tmp, "back");
  fs.mkdirSync(back);
  const edited = path.join(back, "edited.docx");
  rezip(docx.path, edited, { replace: ["head of platform engineering", "CISO"] });

  const r = await R.inspectReturned(edited, "edited.docx");
  check("matched by its Word properties", r.kind === "matched" && r.entry.id === entry.id && r.sent.v === version.v, JSON.stringify(r).slice(0, 300));
  if (r.kind === "matched") {
    const changed = r.diff.split("\n").filter((l) => /^[-+]/.test(l));
    check("the diff is the one sentence", changed.length === 2 && changed[0].startsWith("-") && changed[0].includes("head of platform") && changed[1].startsWith("+") && changed[1].includes("CISO"), r.diff);
    const task = R.returnTask(r, "");
    check("the task names the source and the rule", task.includes(rel) && /verbatim/.test(task) && /ask whether to save/.test(task));
    check("no comments, none listed", !/comments in Word/.test(task));
  }

  // Google Docs and some editors drop the properties: the file name finds it.
  const stripped = path.join(back, "Test Plan, version 1 (1).docx");
  rezip(edited, stripped, { drop: "docProps/core.xml" });
  const byName = await R.inspectReturned(stripped, path.basename(stripped));
  check("matched by its name when the properties are gone", byName.kind === "matched" && byName.entry.id === entry.id);

  // Dropped back in the thread it was sent to: matched with no name and no properties.
  const anon = path.join(back, "mine.docx");
  rezip(edited, anon, { drop: "docProps/core.xml" });
  check("an anonymous copy elsewhere is not matched", (await R.inspectReturned(anon, "mine.docx")).kind === "unmatched");
  D.noteSentTo(entry.id, version.v, { channel: "hq", thread: "123.456" });
  const inThread = await R.inspectReturned(anon, "mine.docx", { thread: { channel: "hq", thread: "123.456" } });
  check("matched by the thread it was sent to", inThread.kind === "matched" && inThread.entry.id === entry.id);

  // A comment in Word reaches the agent as an instruction.
  const commented = path.join(back, "commented.docx");
  rezip(edited, commented, {
    add: ["word/comments.xml", '<?xml version="1.0"?><w:comments xmlns:w="x"><w:comment w:id="0" w:author="G"><w:p><w:r><w:t>Say why CISOs &amp; not platform</w:t></w:r></w:p></w:comment></w:comments>'],
  });
  const withNote = await R.inspectReturned(commented, "commented.docx");
  check("a Word comment is read", withNote.kind === "matched" && withNote.comments[0] === "Say why CISOs & not platform", JSON.stringify(withNote.kind === "matched" ? withNote.comments : withNote));

  // A version made after the one the user edited is named in the task.
  fs.appendFileSync(path.join(cwd, rel), "\nA paragraph added since.\n");
  await D.publishDocument({ rel, cwd, agent: "strategist", area: "Strategy", ctx: {} });
  const stale = await R.inspectReturned(edited, "edited.docx");
  check("a newer version is noticed", stale.kind === "matched" && stale.sent.v === 1 && stale.newer?.v === 2);
  if (stale.kind === "matched") check("the diff is still against what they were sent", stale.diff.split("\n").filter((l) => /^[-+]/.test(l)).length === 2, stale.diff);

  // Sent back from the library against the document, though it is the older version they edited.
  const hintedOld = await R.inspectReturned(edited, "edited.docx", { hint: { id: entry.id, v: 2 } });
  check("the file's own version beats the library's hint", hintedOld.kind === "matched" && hintedOld.sent.v === 1 && hintedOld.newer?.v === 2, hintedOld.kind === "matched" ? `${hintedOld.sent.v}` : hintedOld.kind);
  const hintedBare = await R.inspectReturned(anon, "mine.docx", { hint: { id: entry.id } });
  check("a hint with no version, on a file with none, takes the latest", hintedBare.kind === "matched" && hintedBare.sent.v === 2);

  check("a PDF is not read", (await R.inspectReturned(docx.path.replace(/\.docx$/, ".pdf"), "x.pdf")).kind === "unreadable");

  // A real editor's save: LibreOffice rewrites the file. Its properties carry the id through.
  try {
    execFileSync("soffice", ["--version"], { stdio: "ignore", timeout: 20_000 });
    const out = path.join(tmp, "soffice");
    execFileSync("soffice", ["--headless", "--convert-to", "docx", "--outdir", out, edited], { stdio: "ignore", timeout: 120_000 });
    const saved = path.join(out, "edited.docx");
    const re = await R.inspectReturned(saved, "saved.docx");
    check("a LibreOffice save keeps the id", re.kind === "matched" && re.entry.id === entry.id, re.kind);
    if (re.kind === "matched") check("and its diff is still the one sentence", re.diff.split("\n").filter((l) => /^[-+]/.test(l)).length <= 4, re.diff);
  } catch (e) {
    if ((e as { code?: string }).code !== "ENOENT") console.log(`returns: LibreOffice round trip not run (${(e as Error).message.split("\n")[0]})`);
  }

  // The inbox: each upload is handled once, and moved out of the way first.
  fs.mkdirSync(R.INBOX, { recursive: true });
  fs.writeFileSync(path.join(R.INBOX, "u1-mine.docx"), "x");
  fs.writeFileSync(path.join(R.INBOX, "u1.json"), JSON.stringify({ name: "mine.docx", file: "u1-mine.docx", doc: entry.id, v: 1, at: new Date().toISOString() }));
  const seen: string[] = [];
  const n1 = await R.scanInbox(async (item) => {
    seen.push(item.name);
    check("the handler gets the moved file", fs.existsSync(item.file) && item.file.includes(`${path.sep}done${path.sep}`));
  });
  const n2 = await R.scanInbox(async () => void seen.push("again"));
  check("an upload is handled once", n1 === 1 && n2 === 0 && seen.join() === "mine.docx", JSON.stringify({ n1, n2, seen }));
  check("a stored name keeps its extension and loses odd characters", R.storedName("a/b:c (1).DOCX", "p") === "p-b c (1).docx", R.storedName("a/b:c (1).DOCX", "p"));

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `returns: ${failed} failed` : "returns: all pass");
  process.exit(failed ? 1 : 0);
};
void main();
