// The ask contract: what the tool input becomes, the reply a form sends, and the panel's copy of it.
//   npm test
import assert from "node:assert/strict";
import { answerText, askSummary, isSimple, specFrom } from "./ask.ts";
import type { AskQuestion } from "./ask.ts";

// The panel's copy sits outside this package, so it is loaded by path rather than type-checked here;
// the panel's own build checks its types.
const panelPath = new URL("../lib/answers.ts", import.meta.url).href;
const panel = (await import(panelPath)) as { answerText: (q: AskQuestion[], picks: string[][]) => string; isSimple: (q: AskQuestion[]) => boolean };

const spec = specFrom({
  questions: [
    { question: " Which buyers? ", header: "Buyers", multiSelect: true, options: [{ label: "CFO", description: "Owns the budget" }, { label: "  " }, { label: "CTO" }] },
    { question: "", options: [{ label: "dropped" }] },
    { question: "Which tone?", multiSelect: "yes", options: [{ label: "Plain" }, { label: "Bold" }] },
  ],
});
assert.equal(spec.questions.length, 2, "a question without words is dropped");
assert.deepEqual(spec.questions[0], { question: "Which buyers?", header: "Buyers", multiSelect: true, options: [{ label: "CFO", description: "Owns the budget" }, { label: "CTO" }] });
assert.equal(spec.questions[1].multiSelect, undefined, "only true means several answers");
assert.deepEqual(specFrom({}), { questions: [] });
assert.equal(specFrom({ questions: [1, 2, 3, 4, 5, 6].map((n) => ({ question: `q${n}`, options: [] })) }).questions.length, 4, "at most four questions");

assert.ok(isSimple({ questions: [{ question: "a", options: [] }] }));
assert.ok(!isSimple({ questions: [{ question: "a", multiSelect: true, options: [] }] }));
assert.ok(!isSimple(spec));

assert.equal(answerText({ questions: [spec.questions[0]] }, [["CFO", "CTO"]]), "CFO, CTO");
assert.equal(answerText(spec, [["CFO"], ["Bold"]]), "Buyers: CFO\nWhich tone?: Bold");
assert.equal(answerText(spec, [["CFO"]]), "Buyers: CFO\nWhich tone?: (no answer)");
assert.equal(askSummary(spec), "Which buyers? (and 1 more question)");

// The panel builds the same reply from the same picks.
for (const picks of [[["CFO", "CTO"], ["Plain"]], [["CTO"], []]]) {
  assert.equal(panel.answerText(spec.questions, picks), answerText(spec, picks), "panel and runtime agree");
}
assert.equal(panel.isSimple(spec.questions), isSimple(spec));

console.log("ask: all pass");
