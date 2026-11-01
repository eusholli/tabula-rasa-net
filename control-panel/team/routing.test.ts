import { namedAgent, parseRoute, routeHq, routerPrompt } from "./routing.ts";

/** The #hq router, with the model replaced by a stub. npm test */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const agents = ["head-of-marketing", "intel", "content", "strategist"];
const cands = agents.map((name) => ({ name, description: `${name} card` }));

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
check("the prompt says who can ask whom", routerPrompt("hi", [{ name: "intel", description: "x.", asks: ["strategist"] }]).includes("It can ask strategist"));
check("a trailing full stop is dropped from why", parseRoute('{"agent":"intel","why":"listening."}', agents)?.why === "listening");

const main = async () => {
  let calls = 0;
  const stub = (a: string) => async () => {
    calls++;
    return a;
  };
  const named = await routeHq("content: draft the brief", cands, stub("{}"));
  check("a named agent skips the model", named.agent === "content" && named.how === "named" && calls === 0, JSON.stringify(named));
  const picked = await routeHq("What are buyers saying about agent audits?", cands, stub('{"agent":"intel","why":"listening"}'));
  check("the model picks", picked.agent === "intel" && picked.how === "model" && picked.body.startsWith("What"), JSON.stringify(picked));
  const junk = await routeHq("hmm", cands, stub("not json"));
  check("a bad answer is head-of-marketing", junk.agent === "head-of-marketing" && junk.how === "default");
  const thrown = await routeHq("hmm", cands, async () => {
    throw new Error("down");
  });
  check("a failed call is head-of-marketing", thrown.agent === "head-of-marketing");
  console.log(failed ? `routing: ${failed} failed` : "routing: all pass");
  process.exit(failed ? 1 : 0);
};
void main();
