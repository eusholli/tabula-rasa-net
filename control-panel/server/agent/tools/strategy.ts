import fs from "node:fs";
import { paths } from "../../paths";

// Bounded digest of the decision of record: headings + the first chunk of prose.
// The agent gets strategy context without the full document cost every turn.
export function getStrategySummary(): {
  path: string;
  headings: string[];
  excerpt: string;
} {
  if (!fs.existsSync(paths.strategy)) {
    return { path: paths.strategy, headings: [], excerpt: "(strategy.md not found)" };
  }
  const text = fs.readFileSync(paths.strategy, "utf8");
  const headings = text
    .split("\n")
    .filter((l) => l.startsWith("#"))
    .map((l) => l.trim())
    .slice(0, 40);
  return { path: paths.strategy, headings, excerpt: text.slice(0, 6000) };
}
