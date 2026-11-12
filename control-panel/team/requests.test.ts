import { checkRequest, matchRoute, nextChain, parseRequests, receiverChain, receiverTask, stripRequests, type CheckContext } from "./requests.ts";

/**
 * The guards on agent-to-agent requests, as a case table: no model, no Slack.
 *
 *   npm test
 */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

// ---- parsing ----------------------------------------------------------------------
const text = [
  "Wrote today's findings.",
  "```team-request",
  '{"to": "content", "skill": "content-writer", "class": "C", "task": "Draft brief 1.", "source": "research/content/2026-11-02/findings.md"}',
  "```",
  "```team-request",
  '[{"to": "web", "task": "Answer the pricing question on the site.", "source": "research/content/2026-11-02/findings.md", "class": "b"}]',
  "```",
  "```team-request",
  "{not json}",
  "```",
  "```team-request",
  '{"to": "web"}',
  "```",
].join("\n");
const p = parseRequests(text);
check("parses an object and an array", p.requests.length === 2, JSON.stringify(p.requests));
check("class is upper-cased", p.requests[1]?.class === "B", p.requests[1]?.class);
check("bad JSON is an error, not a guess", p.errors.some((e) => /not JSON/.test(e)), JSON.stringify(p.errors));
check("missing fields are an error", p.errors.some((e) => /to and task/.test(e)), JSON.stringify(p.errors));
check("the summary loses the blocks", stripRequests(text) === "Wrote today's findings.", JSON.stringify(stripRequests(text)));
check("text with no block has no requests", parseRequests("done").requests.length === 0);

// ---- routes -----------------------------------------------------------------------
const routes = ["intel->content:content-writer", "intel->web", "web->content", "intel->strategist"];
check("an exact skill route wins", matchRoute(routes, "intel", "content", "content-writer") === "intel->content:content-writer");
check("a skill the route does not name has no route", matchRoute(routes, "intel", "content", "video") === null);
check("a loose route takes any skill", matchRoute(routes, "intel", "web", "geo-audit") === "intel->web");
check("a loose route takes no skill", matchRoute(routes, "web", "content") === "web->content");
check("direction matters", matchRoute(routes, "content", "intel") === null);
check("spacing and case are ignored", matchRoute(["Intel -> Web"], "intel", "web") === "intel->web");

// ---- guards -----------------------------------------------------------------------
const raised: Record<string, number> = {};
const ctx: CheckContext = {
  settings: { routes, maxHops: 2, routeDailyCap: 3 },
  enabled: (a) => ["intel", "content", "web"].includes(a),
  skillsOf: (a) => ({ content: ["content-writer", "video"], web: ["site-ops", "geo-audit"] } as Record<string, string[]>)[a] ?? [],
  raisedToday: (r) => raised[r] ?? 0,
};
const r1base = { id: "r-0", from: "intel", to: "content", task: "t", class: "C" as const, source: "a.md", route: "intel->content", chain: nextChain("intel", "t0"), fromTask: "x" };
const req = (o: Partial<{ to: string; skill: string; class: string; source: string; task: string }> = {}) => ({
  to: "content", skill: "content-writer", class: "C", source: "research/content/2026-11-02/findings.md", task: "Draft brief 1.", ...o,
});
const root = nextChain("intel", "radar-2026-11-02");
check("a root chain is hop 1 with the sender in it", root.hop === 1 && root.members.join() === "intel" && root.id === "ch-radar-2026-11-02");

const ok = checkRequest("intel", req(), root, ctx);
check("a request on a route passes", ok.ok && ok.route === "intel->content:content-writer" && ok.class === "C", JSON.stringify(ok));
const deny = (name: string, r: ReturnType<typeof checkRequest>, re: RegExp) => check(name, !r.ok && re.test(r.reason), JSON.stringify(r));
// A step on no route is still the user's to take: it reaches a card marked off-route, never trusted.
const off = checkRequest("content", req({ to: "web", skill: "site-ops" }), nextChain("content", "t"), ctx);
check("no route reaches a card, off-route", off.ok && off.offRoute === true && off.route === "content->web:site-ops", JSON.stringify(off));
check("a routed request is not off-route", ok.ok && !ok.offRoute, JSON.stringify(ok));
deny("off-route still checks the receiver's skills", checkRequest("content", req({ to: "web" }), nextChain("content", "t"), ctx), /cannot run/);
const noSource = checkRequest("intel", req({ source: "" }), root, ctx);
check("a step with no source file passes", noSource.ok, JSON.stringify(noSource));
check("a block with no source parses", parseRequests('```team-request\n{"to":"web","task":"t"}\n```').requests[0]?.source === "");
check("the receiver of a sourceless step is told so", !receiverTask({ ...r1base, source: "" }).includes("Read `"));
deny("to itself", checkRequest("intel", req({ to: "intel" }), root, ctx), /itself/);
deny("a disabled receiver", checkRequest("intel", req({ to: "strategist", skill: "" }), root, ctx), /not enabled/);
const offRes = checkRequest("intel", req({ to: "strategist", skill: "" }), root, ctx);
check("a disabled receiver is marked off, a setting not a fault", !offRes.ok && offRes.off === true, JSON.stringify(offRes));
const lacks = checkRequest("intel", req({ to: "web", skill: "website-builder" }), root, ctx);
check("other refusals are not marked off", !lacks.ok && !lacks.off, JSON.stringify(lacks));
deny("a skill the receiver lacks", checkRequest("intel", req({ to: "web", skill: "website-builder" }), root, ctx), /cannot run/);
deny("an absolute source", checkRequest("intel", req({ source: "/etc/passwd" }), root, ctx), /repo path/);
deny("a source that climbs out", checkRequest("intel", req({ source: "research/../../x" }), root, ctx), /repo path/);
deny("an unknown class", checkRequest("intel", req({ class: "D" }), root, ctx), /not A, B or C/);
const noClass = checkRequest("intel", { to: "content", skill: "content-writer", source: "a.md", task: "t" }, root, ctx);
check("no class means C", noClass.ok && noClass.class === "C", JSON.stringify(noClass));

raised["intel->content:content-writer"] = 3;
deny("the daily cap", checkRequest("intel", req(), root, ctx), /daily cap/);
raised["intel->content:content-writer"] = 0;

// The receiver's run extends the chain: content (hop 1) asks web is hop 2, allowed;
// web then asking anyone is hop 3, refused; nobody may ask back into the chain.
const r1 = { id: "r-1", from: "intel", to: "content", task: "t", class: "C" as const, source: "a.md", route: "intel->content:content-writer", chain: root, fromTask: "x" };
const contentChain = receiverChain(r1);
check("the receiver joins the chain", contentChain.members.join() === "intel,content" && contentChain.hop === 1);
const hop2 = nextChain("content", "req-r-1", contentChain);
check("its own request is hop 2", hop2.hop === 2 && hop2.id === root.id, JSON.stringify(hop2));
const ctx2 = { ...ctx, settings: { ...ctx.settings, routes: [...routes, "content->web", "web->intel"] } };
const second = checkRequest("content", req({ to: "web", skill: "site-ops" }), hop2, ctx2);
check("hop 2 passes", second.ok, JSON.stringify(second));
deny("asking back into the chain", checkRequest("content", req({ to: "intel", skill: "" }), hop2, { ...ctx2, settings: { ...ctx2.settings, routes: [...ctx2.settings.routes, "content->intel"] }, enabled: () => true }), /already in chain/);
const webChain = receiverChain({ ...r1, from: "content", to: "web", chain: hop2 });
deny("hop 3", checkRequest("web", req({ to: "content", skill: "" }), nextChain("web", "req-r-2", webChain), ctx2), /max_hops/);

console.log(failed ? `requests: ${failed} failed` : "requests: all pass");
process.exit(failed ? 1 : 0);
