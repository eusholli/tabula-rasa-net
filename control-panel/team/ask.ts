/**
 * A question the agent asks the user (AskUserQuestion), as every surface receives it: one call,
 * one or more questions, each with its options, some taking several answers.
 *
 * Two ways to answer, the same on every surface:
 *   - one question with one answer: a button per option, and a tap is the reply, as it always was;
 *   - anything else (several answers, or several questions): a form, sent once with every answer.
 *
 * The reply the session resumes with is the user's message, built by answerText. The panel keeps a
 * copy of these few lines in lib/answers.ts, because the Next.js app imports nothing from the
 * runtime; ask.test.ts holds the two to the same text.
 */

export interface AskOption {
  label: string;
  description?: string;
}

export interface AskQuestion {
  question: string;
  /** A short label for the question, used to name it in the reply. */
  header?: string;
  /** The user may choose more than one option. */
  multiSelect?: boolean;
  options: AskOption[];
}

export interface AskSpec {
  questions: AskQuestion[];
}

/** The most options a question shows. Slack allows ten in a group; the tool asks for two to four. */
export const MAX_OPTIONS = 5;
/** The most questions one call shows. The tool asks for one to four. */
export const MAX_QUESTIONS = 4;

/** One question with one answer: a tap answers it. Anything else is a form. */
export function isSimple(spec: AskSpec): boolean {
  return spec.questions.length === 1 && !spec.questions[0].multiSelect;
}

/**
 * The reply sent for a form, as the user's message. One question gives its answers alone; several
 * give a line each, named by the question's header (or its words), so the agent can tell which
 * answer belongs to which.
 */
export function answerText(spec: AskSpec, picks: string[][]): string {
  const said = spec.questions.map((_, i) => (picks[i] ?? []).filter(Boolean).join(", "));
  if (spec.questions.length === 1) return said[0];
  return spec.questions.map((q, i) => `${(q.header?.trim() || q.question.trim()).replace(/\s+/g, " ")}: ${said[i] || "(no answer)"}`).join("\n");
}

/**
 * The tool's input as the model sent it, made safe to post: questions without words or options
 * dropped, labels trimmed, and the counts capped.
 */
export function specFrom(input: unknown): AskSpec {
  const raw = (input && typeof input === "object" && Array.isArray((input as { questions?: unknown }).questions) ? (input as { questions: unknown[] }).questions : []) as {
    question?: unknown;
    header?: unknown;
    multiSelect?: unknown;
    options?: unknown;
  }[];
  const questions: AskQuestion[] = [];
  for (const q of raw) {
    if (!q || typeof q.question !== "string" || !q.question.trim()) continue;
    const options = (Array.isArray(q.options) ? q.options : [])
      .map((o) => (o && typeof o === "object" ? (o as { label?: unknown; description?: unknown }) : {}))
      .filter((o) => typeof o.label === "string" && o.label.trim())
      .slice(0, MAX_OPTIONS)
      .map((o) => ({ label: (o.label as string).trim(), ...(typeof o.description === "string" && o.description.trim() ? { description: o.description.trim() } : {}) }));
    questions.push({
      question: q.question.trim(),
      ...(typeof q.header === "string" && q.header.trim() ? { header: q.header.trim() } : {}),
      ...(q.multiSelect === true ? { multiSelect: true } : {}),
      options,
    });
  }
  return { questions: questions.slice(0, MAX_QUESTIONS) };
}

/** The question's words for a log line or a waiting item: the first question, and how many more. */
export function askSummary(spec: AskSpec): string {
  const first = spec.questions[0]?.question ?? "";
  const more = spec.questions.length - 1;
  return more > 0 ? `${first} (and ${more} more question${more > 1 ? "s" : ""})` : first;
}

/** What the model reads after asking, on both harnesses. */
export const ASK_POSTED =
  "Not an error: your questions have been posted in the thread as one message, and the user can see them. A question with multiSelect takes several answers, and several questions are answered together, so all the answers arrive at once as their next message in this conversation, one line per question. They may also reply in their own words. Do not repeat the questions or say they failed. End your turn now in one short line.";

/** How the tool reads to the model, on the Strands harness (Claude Code describes its own). */
export const ASK_TOOL_DESCRIPTION =
  "Ask the user one to four questions in one message, each with two to four options (a label and an optional description). Set multiSelect on a question where more than one answer may apply; the user then ticks every answer that fits. Ask related questions in one call: the user answers them together and the answers arrive as their next message, one line per question. End your turn after asking.";

/**
 * Every word of the questions through a surface's reader gate, side by side: questions, headers,
 * labels and descriptions. A label the gate empties is dropped, and a question left with no words.
 */
export async function gateSpec(spec: AskSpec, gate: (text: string) => Promise<string>, max = { label: 300, header: 60 }): Promise<AskSpec> {
  const questions = await Promise.all(
    spec.questions.map(async (q): Promise<AskQuestion> => {
      const [question, header, options] = await Promise.all([
        gate(q.question),
        q.header ? gate(q.header) : Promise.resolve(""),
        Promise.all(
          q.options.slice(0, MAX_OPTIONS).map(async (o): Promise<AskOption | null> => {
            const [label, description] = await Promise.all([gate(o.label), o.description ? gate(o.description) : Promise.resolve("")]);
            const l = label.trim().slice(0, max.label);
            const d = description.trim().slice(0, max.label);
            return l ? (d ? { label: l, description: d } : { label: l }) : null;
          }),
        ),
      ]);
      const h = header.trim().slice(0, max.header);
      return { question: question.trim(), ...(h ? { header: h } : {}), ...(q.multiSelect ? { multiSelect: true } : {}), options: options.filter((o): o is AskOption => !!o) };
    }),
  );
  return { questions: questions.filter((q) => q.question) };
}

/** The questions as plain lines, for the terminal and a trial's log. */
export function askPlain(spec: AskSpec): string {
  return spec.questions
    .map((q) => [`${q.question}${q.multiSelect ? " (choose any)" : ""}`, ...q.options.map((o, i) => `  ${i + 1}. ${o.label}${o.description ? `: ${o.description}` : ""}`)].join("\n"))
    .join("\n\n");
}
