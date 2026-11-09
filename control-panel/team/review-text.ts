/** The ops review's opening "Verdict:" and "Deciding:" lines, and what follows them. */
export function splitReview(review: string): { verdict: string; deciding: string; rest: string } {
  const lines = review.split("\n");
  let verdict = "";
  let deciding = "";
  const rest: string[] = [];
  for (const l of lines) {
    const t = l.replace(/^[*_\s]+|[*_\s]+$/g, "");
    const v = t.match(/^verdict:\s*(.+)$/i);
    const d = t.match(/^deciding:\s*(.+)$/i);
    if (v && !verdict) verdict = v[1].replace(/\*+/g, "");
    else if (d && !deciding) deciding = d[1].replace(/\*+/g, "");
    else rest.push(l);
  }
  return { verdict, deciding, rest: rest.join("\n").trim() };
}
