import { namedAgent, parseRoute, routeHq, routerPrompt, skillDescription } from "./routing.ts";

/** The #hq router, with the model replaced by a stub. npm test */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const agents = ["head-of-marketing", "intel", "content", "strategist"];
const cands = agents.map((name) => ({ name, description: `${name} card`, skills: name === "strategist" ? [{ name: "strategy", description: "the strategy" }, { name: "company-spec", description: "the spec" }] : [] }));
const skillsOf = (a: string) => (cands.find((c) => c.name === a)?.skills ?? []).map((k) => k.name);

check("a name and colon routes", namedAgent("intel: what is HN saying?", agents)?.agent === "intel");
check("an @name routes", namedAgent("@strategist review the category", agents)?.body === "review the category");
check("hom is head-of-marketing", namedAgent("hom: plan the week", agents)?.agent === "head-of-marketing");
check("a disabled agent's name is not a route", namedAgent("web: fix the page", agents) === null);
check("an ordinary sentence with a colon is not a name", namedAgent("Question: what changed?", agents) === null);

check("the router's JSON is read", parseRoute('{"agent":"intel","why":"buyer talk"}', agents)?.agent === "intel");
check("JSON inside prose is read", parseRoute('Sure. {"agent": "Content", "why": "a draft"}', agents)?.agent === "content");
check("an agent not enabled is refused", parseRoute('{"agent":"web","why":"x"}', agents) === null);
check("no JSON is refused", parseRoute("intel", agents) === null);
check("the prompt lists the agents", routerPrompt("hi", cands).includes("- intel: intel card"));
check("the prompt carries nothing about request routes", !/team-request|can ask/i.test(routerPrompt("hi", cands)));
check("a trailing full stop is dropped from why", parseRoute('{"agent":"intel","why":"listening."}', agents)?.why === "listening");
check("skill and mode are read", JSON.stringify(parseRoute('{"agent":"strategist","skill":"strategy","mode":"co-create","why":"x"}', agents, skillsOf)) === JSON.stringify({ agent: "strategist", why: "x", skill: "strategy", mode: "co-create" }));
check("a skill the agent lacks is dropped", parseRoute('{"agent":"intel","skill":"strategy","mode":"task","why":"x"}', agents, skillsOf)?.skill === undefined);
check("an unknown mode is a conversation", parseRoute('{"agent":"intel","mode":"go","why":"x"}', agents)?.mode === "co-create");
check("the prompt lists skills under their agent", routerPrompt("hi", cands).includes("    skill strategy: the strategy"));
const owned = cands.map((c) => (c.name === "strategist" ? { ...c, owns: ["research/acme/strategy.md"] } : c));
check("the prompt lists what each agent owns", routerPrompt("hi", owned).includes("    owns: research/acme/strategy.md"));
check("an agent that owns nothing gets no owns line", !routerPrompt("hi", owned).includes("- intel: intel card\n    owns"));
check("a document goes to its owner however it is phrased", /goes to the agent that owns it/.test(routerPrompt("hi", owned)));
check("the prompt names the three modes", ["answer:", "co-create:", "task:"].every((m) => routerPrompt("hi", cands).includes(`- ${m}`)));

const main = async () => {
  let calls = 0;
  const stub = (a: string) => async () => {
    calls++;
    return a;
  };
  const named = await routeHq("content: draft the brief", cands, stub('{"agent":"intel","mode":"task","why":"x"}'));
  check("a named agent stays named; the model's agent is ignored", named.agent === "content" && named.how === "named" && named.mode === "co-create" && named.body === "draft the brief", JSON.stringify(named));
  const namedSkill = await routeHq("strategist: revisit the buyers", cands, stub('{"agent":"strategist","skill":"strategy","mode":"co-create","why":"x"}'));
  check("a named agent gets the skill and mode", namedSkill.skill === "strategy" && namedSkill.mode === "co-create", JSON.stringify(namedSkill));
  const picked = await routeHq("What are buyers saying about agent audits?", cands, stub('{"agent":"intel","mode":"answer","why":"listening"}'));
  check("the model picks", picked.agent === "intel" && picked.how === "model" && picked.mode === "answer" && picked.body.startsWith("What"), JSON.stringify(picked));
  const junk = await routeHq("hmm", cands, stub("not json"));
  check("a bad answer is head-of-marketing, in a conversation", junk.agent === "head-of-marketing" && junk.how === "default" && junk.mode === "co-create");
  check("a real skill's description is read, without its refusals", /strategy/i.test(skillDescription("strategy")) && !/DO NOT USE/.test(skillDescription("strategy")));
  const thrown = await routeHq("hmm", cands, async () => {
    throw new Error("down");
  });
  check("a failed call is head-of-marketing", thrown.agent === "head-of-marketing");
  console.log(failed ? `routing: ${failed} failed` : "routing: all pass");
  process.exit(failed ? 1 : 0);
};
void main();

// Display names route like ids, since the user only ever sees the display name.
{
  const shown = { intel: "Market Intel", strategist: "Strategy", "head-of-marketing": "Head of Marketing", content: "Content" };
  const ids = ["intel", "strategist", "head-of-marketing", "content"];
  const a = namedAgent("Market Intel: what is HN saying?", ids, shown);
  if (a?.agent !== "intel" || a.body !== "what is HN saying?") throw new Error(`display name with colon: ${JSON.stringify(a)}`);
  if (namedAgent("@Strategy review the category", ids, shown)?.agent !== "strategist") throw new Error("@display name");
  if (namedAgent("head of marketing, plan the week", ids, shown)?.agent !== "head-of-marketing") throw new Error("display name, any case");
  if (namedAgent("Strategy is what we lack. Thoughts?", ids, shown) !== null) throw new Error("a sentence starting with a display name is not a name");
  if (namedAgent("Search: fix the page", ids, { ...shown, search: "Search" }) !== null) throw new Error("a disabled agent's display name is not a route");
  console.log("routing: display names pass");
}
