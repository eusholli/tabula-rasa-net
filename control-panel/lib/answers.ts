// A question the team asked in a conversation, as the page shows it, and the reply a form sends.
// The runtime's own copy is team/ask.ts; the Next.js app imports nothing from the runtime, so these
// few lines are kept twice, and team/ask.test.ts holds the two to the same text.

export interface AskOption {
  label: string;
  description?: string;
}

export interface AskQuestion {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: AskOption[];
}

/** One question with one answer: a tap answers it. Anything else is a form. */
export function isSimple(questions: AskQuestion[]): boolean {
  return questions.length === 1 && !questions[0].multiSelect;
}

/** One question gives its answers alone; several give a line each, named by header or words. */
export function answerText(questions: AskQuestion[], picks: string[][]): string {
  const said = questions.map((_, i) => (picks[i] ?? []).filter(Boolean).join(", "));
  if (questions.length === 1) return said[0];
  return questions.map((q, i) => `${(q.header?.trim() || q.question.trim()).replace(/\s+/g, " ")}: ${said[i] || "(no answer)"}`).join("\n");
}
