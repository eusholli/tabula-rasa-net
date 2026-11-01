/**
 * The shared ledgers under concurrent runs.
 *
 * `gtm.py ledger-add` gives a new row the next ID after the highest in the file
 * it can see. Two runs that start from the same tip both see S85 as the highest,
 * both write S86, and both insert their row after the last one. The second to
 * land then conflicts on the ledger, and its whole run is lost for a line any
 * script could have written.
 *
 * So before a run lands, a ledger both it and the approved branch changed is
 * rebuilt: the approved branch's ledger, with the run's edits applied to it and
 * the run's new rows appended under the next free IDs. A new row whose source
 * (or, for an assumption, whose claim) the approved branch already holds takes
 * that row's ID instead of adding a second. The run's own files then have their
 * tags moved to match. Only the run's versions are rewritten, and an ID the run
 * added did not exist at its base, so a tag pointing at it can only mean the
 * run's row.
 */

export type IdMap = Map<string, string>;

const ROW = /^\|\s*([SA])(\d+)\s*\|/;

interface Row {
  id: string;
  line: string;
}

function rows(text: string, prefix: string): Row[] {
  const out: Row[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(ROW);
    if (m && m[1] === prefix) out.push({ id: `${m[1]}${m[2]}`, line });
  }
  return out;
}

function cells(line: string): string[] {
  return line.split("|").slice(1, -1).map((c) => c.trim());
}

/** What makes two rows the same entry: the page for a source, the claim for an assumption. */
function sameKey(prefix: string, line: string): string {
  const c = cells(line);
  if (prefix === "A") return (c[1] ?? "").toLowerCase().replace(/\s+/g, " ");
  try {
    const u = new URL((c[2] ?? "").replace(/^<|>$/g, ""));
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`.toLowerCase();
  } catch {
    return (c[2] ?? "").toLowerCase();
  }
}

function num(id: string): number {
  return Number(id.slice(1));
}

function withId(line: string, id: string): string {
  return line.replace(ROW, (m) => m.replace(/[SA]\d+/, id));
}

export type Reconciled = { ok: true; text: string; map: IdMap } | { ok: false; detail: string };

/**
 * One ledger, rebuilt on top of what landed. `base` is where the run started,
 * `run` is the run's version, `tip` is the approved branch's version now.
 */
export function reconcileLedger(base: string, run: string, tip: string, prefix: "S" | "A"): Reconciled {
  const baseRows = new Map(rows(base, prefix).map((r) => [r.id, r.line]));
  const tipRows = rows(tip, prefix);
  const tipById = new Map(tipRows.map((r) => [r.id, r.line]));
  const lines = tip.split("\n");
  const map: IdMap = new Map();

  const runRows = rows(run, prefix);

  // Rows the run edited or removed: applied only where the approved branch left the row alone.
  for (const [id, was] of baseRows) {
    const now = runRows.find((r) => r.id === id)?.line;
    if (now === was) continue;
    const there = tipById.get(id);
    if (there === undefined || there === now) continue;
    if (there !== was) return { ok: false, detail: `${id} was changed both by this run and by work that landed since it started` };
    const i = lines.indexOf(there);
    if (now === undefined) lines.splice(i, 1);
    else lines[i] = now;
  }

  // Rows the run added: the next free ID, or the row that already holds the same source.
  let next = Math.max(0, ...tipRows.map((r) => num(r.id)));
  const keys = new Map(tipRows.map((r) => [sameKey(prefix, r.line), r.id]));
  for (const r of runRows) {
    if (baseRows.has(r.id)) continue;
    const known = keys.get(sameKey(prefix, r.line));
    if (known) {
      if (known !== r.id) map.set(r.id, known);
      continue;
    }
    const id = `${prefix}${++next}`;
    if (id !== r.id) map.set(r.id, id);
    const line = withId(r.line, id);
    keys.set(sameKey(prefix, line), id);
    const last = lines.reduce((at, l, i) => (l.match(ROW)?.[1] === prefix ? i : at), -1);
    const sep = lines.findIndex((l) => /^\|\s*-{3}/.test(l));
    lines.splice((last >= 0 ? last : sep) + 1, 0, line);
  }
  return { ok: true, text: lines.join("\n"), map };
}

/** Moves `[S86]`-style tags. One pass, so S86->S87 and S87->S88 never chain. */
export function rewriteTags(text: string, map: IdMap): string {
  if (map.size === 0) return text;
  return text.replace(/\[([SA]\d+)\]/g, (m, id: string) => (map.has(id) ? `[${map.get(id)}]` : m));
}

/** A document with a ledger table of its own resolves its tags there, not in the shared ledger. */
export function hasOwnLedger(text: string): boolean {
  return text.split("\n").some((l) => ROW.test(l));
}
