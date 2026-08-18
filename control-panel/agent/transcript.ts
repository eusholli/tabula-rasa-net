import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, SLUG } from "./config.ts";
import { commitTranscript } from "./git.ts";

/**
 * The one file a console conversation writes.
 *
 * The server owns it, not the model. That is the whole guarantee: the agent has
 * no write tool at all (see permissions.ts), so it is structurally incapable of
 * touching `strategy.md`, `company_specification.md`, the website, or anything
 * else in the repo. What a participant says still gets recorded, because this
 * writes it for them.
 *
 * The file lands in the strategy skill's existing interview archive, under a
 * `console/` subdirectory so a console conversation is distinguishable from a
 * CLI session's own archive file. The archive's doctrine applies unchanged
 * (`.cline/skills/strategy/SKILL.md`): participant input is verbatim, the file
 * is written after every turn rather than at the end, and it is deliberately
 * not `verify`-gated, because verbatim input cannot be held to tag discipline.
 *
 * Names carry the session UUID, so two people talking on two machines at the
 * same time can never write the same path. That is what makes the git side
 * conflict-free without any coordination.
 */

const DIR = path.join(REPO_ROOT, "research", SLUG, "strategy", "interviews", "console");

export interface Participant {
  name: string;
  role: string;
}

type Entry =
  | { kind: "participant"; at: string; text: string }
  | { kind: "console"; at: string; text: string }
  | { kind: "refused"; at: string; tool: string; reason: string };

export class Transcript {
  readonly relPath: string;
  readonly absPath: string;

  private entries: Entry[] = [];
  private participant: Participant = { name: "unnamed", role: "unstated" };
  private turn = 0;
  /** Serialises disk and git work so two fast turns cannot interleave. */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly sessionId: string,
    private readonly startedAt: string,
    private readonly model: string,
    private readonly effort: string,
  ) {
    const d = new Date(startedAt);
    const stamp = `${d.toISOString().slice(0, 10)}-${String(d.getHours()).padStart(2, "0")}${String(
      d.getMinutes(),
    ).padStart(2, "0")}`;
    const name = `${stamp}-${sessionId.slice(0, 8)}.md`;
    this.relPath = path.join("research", SLUG, "strategy", "interviews", "console", name);
    this.absPath = path.join(DIR, name);
  }

  /** Who the record says is speaking. Shown back to them in the console header. */
  get who(): Participant {
    return { ...this.participant };
  }

  setParticipant(p: Partial<Participant>): void {
    if (p.name?.trim()) this.participant.name = p.name.trim();
    if (p.role?.trim()) this.participant.role = p.role.trim();
  }

  recordParticipant(text: string): void {
    this.turn += 1;
    this.entries.push({ kind: "participant", at: new Date().toISOString(), text });
    this.flush();
  }

  recordConsole(text: string): void {
    if (!text.trim()) return;
    this.entries.push({ kind: "console", at: new Date().toISOString(), text });
    this.flush();
  }

  /**
   * A tool the policy refused. Recorded so a later reader can see what the
   * console tried and could not do, rather than finding an unexplained gap.
   */
  recordRefusal(tool: string, reason: string): void {
    this.entries.push({ kind: "refused", at: new Date().toISOString(), tool, reason });
  }

  /** Write the file whole, then commit it. Queued, so turns land in order. */
  private flush(): void {
    const body = this.render();
    const turn = this.turn;
    this.queue = this.queue
      .then(async () => {
        fs.mkdirSync(DIR, { recursive: true });
        fs.writeFileSync(this.absPath, body, "utf8");
        await commitTranscript(this.relPath, body, this.sessionId, turn);
      })
      .catch((err) => {
        console.error(`[agent] transcript write failed: ${(err as Error).message}`);
      });
  }

  /** Wait for pending writes. Used when a session closes. */
  async settle(): Promise<void> {
    await this.queue;
  }

  render(): string {
    const fm = [
      "---",
      "type: console-interview",
      `session: ${this.sessionId}`,
      `participant: ${yaml(this.participant.name)}`,
      `role: ${yaml(this.participant.role)}`,
      `started: ${this.startedAt}`,
      `model: ${this.model}`,
      `effort: ${this.effort}`,
      "status: pending-ingest",
      "---",
      "",
    ];

    const head = [
      `# Console interview: ${this.participant.name}`,
      "",
      "Recorded by the client console. The participant's words are verbatim; the",
      "console's replies are as sent. Nothing in this conversation changed any",
      "company file. The strategy skill reads this at Phase 0 and decides what,",
      "if anything, to adopt.",
      "",
    ];

    const body: string[] = [];
    for (const e of this.entries) {
      if (e.kind === "participant") {
        body.push(`### ${this.participant.name} — ${e.at}`, "", e.text.trim(), "");
      } else if (e.kind === "console") {
        body.push(`### Console — ${e.at}`, "", e.text.trim(), "");
      } else {
        body.push(`> Refused: ${e.tool}. ${e.reason}`, "");
      }
    }

    return [...fm, ...head, ...body, ...this.references()].join("\n");
  }

  /**
   * Every link a participant offered, with the sentence around it.
   *
   * Built by regex rather than asked of the model, so it is complete and
   * machine-readable. The strategy skill hands these to `gtm.py wiki-inbox
   * --urls` and appends the ones that become cited evidence to the spec's
   * Source Ledger. A claim with a link behind it can become evidence; one
   * without stays an assumption.
   */
  private references(): string[] {
    const seen = new Map<string, string>();
    for (const e of this.entries) {
      if (e.kind !== "participant") continue;
      for (const m of e.text.matchAll(/https?:\/\/[^\s<>()[\]"']+/g)) {
        const url = m[0].replace(/[.,;:]+$/, "");
        if (seen.has(url)) continue;
        seen.set(url, context(e.text, m.index ?? 0, url.length));
      }
    }
    if (seen.size === 0) {
      return ["## References offered", "", "None. Every claim here is unsourced.", ""];
    }
    const rows = [...seen].map(([url, ctx]) => `| ${url} | ${ctx.replace(/\|/g, "\\|")} |`);
    return [
      "## References offered",
      "",
      "| URL | Said in support of |",
      "| --- | --- |",
      ...rows,
      "",
    ];
  }
}

/** The sentence a URL appeared in, trimmed to something a table can hold. */
function context(text: string, at: number, urlLength: number): string {
  // A sentence ends at punctuation followed by space, not at any full stop:
  // a URL is full of dots, and splitting on those leaves "See https://example."
  let start = 0;
  for (const m of text.slice(0, at).matchAll(/[.!?]\s/g)) start = (m.index ?? 0) + m[0].length;
  const after = text.slice(at + urlLength);
  const tail = after.search(/[.!?](\s|$)/);
  const end = tail === -1 ? text.length : at + urlLength + tail + 1;
  const sentence = text.slice(start, end).replace(/\s+/g, " ").trim();
  return sentence.length > 200 ? `${sentence.slice(0, 197)}...` : sentence || "(no context)";
}

/** Quote a frontmatter value when it could otherwise break the YAML. */
function yaml(v: string): string {
  return /^[\w .'-]+$/.test(v) ? v : JSON.stringify(v);
}
