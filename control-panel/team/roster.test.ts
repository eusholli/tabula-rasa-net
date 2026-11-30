import { SLUG } from "./config.ts";
import { activeAgent, loadCards, parseCard, RETIRED, retiredByChannel, type AgentCard } from "./roster.ts";

/**
 * Each path has one owner. The runtime settles a nested claim by the longest match and a
 * Mac session takes no lock, so two cards whose `owns` nest look disjoint while both can
 * write the inner path. Every card that is not parked counts, enabled on the server or not:
 * web and search are off there and still run on the Mac. npm test
 */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

/** A claim as the prefix it covers: a glob claims everything up to its first wildcard. */
function prefix(p: string): string {
  const star = p.indexOf("*");
  return star === -1 ? p : p.slice(0, star);
}

function covers(outer: string, inner: string): boolean {
  const o = prefix(outer);
  const i = prefix(inner);
  if (o === i) return true;
  return o.endsWith("/") ? i.startsWith(o) : i.startsWith(`${o}/`);
}

/** "a:path|b:path" for every pair of live cards whose claims nest, a before b alphabetically. */
function overlaps(cards: AgentCard[]): string[] {
  const live = cards.filter((c) => !c.parked).sort((a, b) => a.name.localeCompare(b.name));
  const out: string[] = [];
  for (let x = 0; x < live.length; x++)
    for (let y = x + 1; y < live.length; y++)
      for (const p of live[x].owns)
        for (const q of live[y].owns)
          if (covers(p, q) || covers(q, p)) out.push(`${live[x].name}:${p}|${live[y].name}:${q}`);
  return out.sort();
}

const card = (name: string, owns: string[], parked = false) =>
  parseCard(`---\nname: ${name}\nowns:\n${owns.map((o) => `  - ${o}`).join("\n")}\n${parked ? "parked: true\n" : ""}---\n`, "acme");

check("disjoint claims pass", overlaps([card("a", ["research/{slug}/a/"]), card("b", ["research/{slug}/b/"])]).length === 0);
check("a directory inside another fails", overlaps([card("a", ["research/{slug}/cmo/"]), card("b", ["research/{slug}/cmo/plans/"])]).length === 1);
check("the same path twice fails", overlaps([card("a", ["strategy.md"]), card("b", ["strategy.md"])]).length === 1);
check("a glob inside a directory fails", overlaps([card("a", ["research/content/*/findings.md"]), card("b", ["research/content/"])]).length === 1);
check("a file inside a directory fails", overlaps([card("a", ["website/src/app/globals.css"]), card("b", ["website/"])]).length === 1);
check("a shared name prefix is not nesting", overlaps([card("a", ["research/{slug}/web"]), card("b", ["research/{slug}/website/"])]).length === 0);
check("a parked card claims nothing", overlaps([card("a", ["website/"]), card("b", ["website/"], true)]).length === 0);

// The one overlap meant to last: brand owns the site's design tokens inside web's site.
const EXCEPTIONS = new Set(["brand:website/src/app/globals.css|web:website/"]);
// Overlaps the areas refactor removes in P4. Each line here is a debt: delete it when the
// cards stop nesting, and the check below fails until you do.
const real = overlaps([...loadCards().values()].map((c) => ({ ...c, owns: c.owns.map((o) => o.replace(`research/${SLUG}/`, "research/{slug}/")) })));
for (const o of real) check("no two live cards own the same path", EXCEPTIONS.has(o), o);

// A card deleted in the areas refactor still hands its work on, by id and by channel.
const live = new Map(["company", "campaigns", "web"].map((n) => [n, card(n, [])]));
const on = ["company", "campaigns", "web"];
check("a retired id reaches its successor", activeAgent("strategist", live, on) === "company" && activeAgent("search", live, on) === "web" && activeAgent("head-of-marketing", live, on) === "campaigns" && activeAgent("comms", live, on) === "campaigns");
check("a retired id whose successor is off names the successor, never the missing card", activeAgent("search", live, ["company", "campaigns"]) === "web");
check("a retired channel names its card", retiredByChannel("seo") === "search" && retiredByChannel("demand") === "demand" && retiredByChannel("hq") === undefined);
const disk = loadCards();
for (const [id, r] of Object.entries(RETIRED)) {
  check("a retired card is gone from disk", !disk.has(id), id);
  check("a retired card's successor has a card", disk.has(r.successor), `${id} -> ${r.successor}`);
}

if (failed) {
  console.error(`roster.test.ts: ${failed} failed`);
  process.exit(1);
}
console.log("roster.test.ts: ok");
