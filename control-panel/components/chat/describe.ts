/**
 * Turns a tool call into something a non-technical client can read.
 *
 * This is the substitute for showing a terminal. The client never sees
 * `Bash(uv run .cline/shared/scripts/gtm.py verify --links)`; they see
 * "Checking every claim has a source behind it". Where a tool genuinely is
 * about a document, we name the document the way the engagement talks about it
 * rather than by its path.
 *
 * Anything unrecognised falls back to a plain sentence, never raw JSON — an
 * unknown tool should look unremarkable, not broken.
 */

import { skillName } from "../../team/reader";

export type ToolDescription = {
  /** Uppercase mono micro-label: the category of work. */
  label: string;
  /** One sentence, sentence case, no path and no jargon. */
  sentence: string;
};

/** Documents the engagement refers to by name rather than by file. */
const NAMED_DOCUMENTS: [RegExp, string][] = [
  [/^company_specification\.md$/, "the company specification"],
  [/^strategy\.md$/, "the strategy"],
  [/^README\.md$/, "the handbook"],
  [/\/client-update\/[^/]+\.md$/, "a client update"],
  [/\/cmo\/[^/]+\.md$/, "a CMO briefing"],
  [/\/geo-audit\//, "the AI visibility report"],
  [/\/brand-kit\//, "the brand kit"],
  [/\/website\/[^/]+audit[^/]*\.md$/, "a website audit"],
  [/\/wiki\//, "the research vault"],
  [/^research\/content\//, "a content draft"],
  [/^website\//, "the website"],
];

/** A readable name for a file, preferring the engagement's own vocabulary. */
export function documentName(rawPath: string): string {
  const path = rawPath.replace(/^\.\//, "");
  for (const [re, name] of NAMED_DOCUMENTS) {
    if (re.test(path)) return name;
  }
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.(md|json|txt|tsx?|jsx?|css)$/, "").replace(/[-_]/g, " ");
}

/** Commands we can name outright. Order matters: first match wins. */
const COMMANDS: [RegExp, string][] = [
  [/gtm\.py verify/, "Checking every claim has a source behind it"],
  [/gtm\.py validate/, "Re-reading the company specification"],
  [/gtm\.py discover/, "Looking for competitors to study"],
  [/gtm\.py harvest/, "Reading competitor and press pages"],
  [/gtm\.py voices/, "Listening to what buyers say in public"],
  [/gtm\.py diff/, "Checking what changed since last time"],
  [/gtm\.py changes/, "Gathering up the pending changes"],
  [/gtm\.py wiki-scan/, "Filing newly added research material"],
  [/gtm\.py wiki-sweep/, "Looking for new sources worth reading"],
  [/gtm\.py wiki-signals/, "Reading this week's market signals"],
  [/run_audit\.py/, "Asking the AI assistants what they say about us"],
  [/(pnpm|npm).*(run )?build/, "Rebuilding the website"],
  [/(pnpm|npm).*(run )?lint/, "Checking the website code is tidy"],
  [/(pnpm|npm).*dev/, "Starting the website preview"],
  [/^git\b/, "Looking at the change history"],
];

function str(input: Record<string, unknown>, key: string): string {
  const v = input[key];
  return typeof v === "string" ? v : "";
}

export function describe(toolName: string, input: Record<string, unknown>): ToolDescription {
  switch (toolName) {
    case "Read":
    case "NotebookRead":
      return { label: "Reading", sentence: `Reading ${documentName(str(input, "file_path"))}` };

    case "Write":
      return { label: "Writing", sentence: `Writing ${documentName(str(input, "file_path"))}` };

    case "Edit":
    case "NotebookEdit":
      return { label: "Editing", sentence: `Editing ${documentName(str(input, "file_path"))}` };

    case "Glob":
      return { label: "Looking", sentence: "Looking for the right files" };

    case "Grep": {
      const pattern = str(input, "pattern");
      return {
        label: "Searching",
        sentence: pattern ? `Searching for “${pattern}”` : "Searching the project",
      };
    }

    case "Bash":
    case "BashOutput": {
      const command = str(input, "command");
      for (const [re, sentence] of COMMANDS) {
        if (re.test(command)) return { label: "Running", sentence };
      }
      // A plain read of a document should say so. The model reaches for grep or
      // head as readily as the Read tool, and "Running a command" for what is
      // really "looking through the strategy" is the generic fallback R1 exists
      // to prevent.
      const look = command.match(
        /^(?:grep|rg|cat|head|tail|less|wc)\b[^|]*?([\w./-]+\.(?:md|json|txt|csv))/,
      );
      if (look) return { label: "Reading", sentence: `Looking through ${documentName(look[1])}` };

      // The model writes a short description for its own commands; it is
      // already plain English and better than anything we could infer.
      const given = str(input, "description");
      return { label: "Running", sentence: given || "Running a command" };
    }

    case "WebSearch": {
      const query = str(input, "query");
      return {
        label: "Web",
        sentence: query ? `Searching the web for “${query}”` : "Searching the web",
      };
    }

    case "WebFetch":
      return { label: "Web", sentence: "Reading a page on the web" };

    case "Skill": {
      const skill = str(input, "command") || str(input, "skill");
      return { label: "Starting", sentence: skill ? `Starting ${skillName(skill)}` : "Starting a piece of work" };
    }

    case "Task":
      return { label: "Delegating", sentence: "Handing part of this to a helper" };

    case "TodoWrite":
      return { label: "Planning", sentence: "Updating the plan for this piece of work" };

    default:
      return { label: "Working", sentence: `Using ${toolName}` };
  }
}
