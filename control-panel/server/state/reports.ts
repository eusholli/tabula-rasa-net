import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// The performance agent's weekly read, research/<slug>/reports/<date>-week.md: the newest one,
// its title and its first section in words. Read-only; the panel never writes a report.

export interface WeekReport {
  date: string;
  title: string;
  /** The first paragraphs under the first `##` heading, evidence tags removed. */
  summary: string;
  file: string;
}

const plain = (t: string) =>
  t
    .replace(/\s*`?\[(?:S\d+|A\d+|Inferred|Assumption)\]`?/g, "")
    .replace(/`/g, "")
    .trim();

export function latestWeek(dir = paths.reports): WeekReport | null {
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  } catch {
    return null;
  }
  const name = names.filter((n) => /^\d{4}-\d{2}-\d{2}-week\.md$/.test(n)).sort().at(-1);
  if (!name) return null;
  const file = path.join(/*turbopackIgnore: true*/ dir, name);
  let text = "";
  try {
    text = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const title = plain(/^#\s+(.+)$/m.exec(body)?.[1] ?? `The week to ${name.slice(0, 10)}`);
  const lines = body.split("\n");
  const first = lines.findIndex((l) => /^##\s/.test(l));
  const rest = first < 0 ? [] : lines.slice(first + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s/.test(l));
  const summary = plain(
    rest
      .slice(0, end < 0 ? undefined : end)
      .join("\n")
      .split(/\n{2,}/)
      .slice(0, 2)
      .join("\n\n"),
  );
  return { date: name.slice(0, 10), title, summary, file };
}

// The performance agent's daily brief, research/<slug>/reports/<date>-brief.md: a one-sentence
// headline, up to five Summary lines and an optional For you line. Home opens with the newest one.

export interface Brief {
  date: string;
  headline: string;
  lines: string[];
  forYou?: string;
}

/** The body of one `## Heading` section of a report. */
function part(body: string, heading: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${heading}\\s*$`, "i").test(l.trim()));
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s/.test(l));
  return rest.slice(0, end < 0 ? undefined : end).join("\n").trim();
}

export function latestBrief(dir = paths.reports): Brief | null {
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  } catch {
    return null;
  }
  const name = names.filter((n) => /^\d{4}-\d{2}-\d{2}-brief\.md$/.test(n)).sort().at(-1);
  if (!name) return null;
  let text = "";
  try {
    text = fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, name), "utf8");
  } catch {
    return null;
  }
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const headline = plain(/^#\s+(.+)$/m.exec(body)?.[1] ?? "");
  const lines = part(body, "Summary")
    .split("\n")
    .filter((l) => /^\s*[-*]\s+/.test(l))
    .map((l) => plain(l.replace(/^\s*[-*]\s+/, "")))
    .filter(Boolean)
    .slice(0, 5);
  const you = plain(part(body, "For you").replace(/\s*\n\s*/g, " "));
  if (!headline && !lines.length) return null;
  return {
    date: name.slice(0, 10),
    headline,
    lines,
    forYou: you && !/^nothing today\.?$/i.test(you) ? you : undefined,
  };
}
