/**
 * Where a run's questions go. Slack in production (slack.ts); the terminal for
 * a local dry run (cli.ts). The runner knows nothing about either.
 */

export type Verdict = "approve" | "reject";

/**
 * A file handed to the user: a document export (Word, PDF) or a file from the
 * run as it is on disk. `path` is read as bytes, so a .docx or an image arrives
 * intact; `content` is for text the runtime made in memory.
 */
export interface SharedFile {
  /** The file name the user sees. Never a repo path. */
  name: string;
  title?: string;
  path?: string;
  content?: string;
  /** A line posted with the file in Slack, such as where else the user can find it. */
  comment?: string;
}

export interface ActionRequest {
  runId: string;
  agent: string;
  /** The agent's one-line reason, in the user's terms: what this buys and roughly what it costs. */
  title: string;
  /**
   * The exact command. The card shows the reason; the command goes to the
   * operator channel under the card, and Approve runs exactly that command.
   */
  detail: string;
  /** The conversation the run is in, which is told the card is waiting. */
  thread?: ReplyTarget;
}

export interface DiffRequest {
  runId: string;
  agent: string;
  task: string;
  /** The agent's own closing summary. */
  summary: string;
  /** The ops review's plain-language account of the diff. */
  review: string;
  stat: string;
  committed: string[];
  dropped: string[];
  costUsd: number;
  credential: string;
  /** The branch Approve commits to. */
  landsOn: string;
  /** Set when another agent asked for this run: who, and in their words. */
  requestedBy?: { from: string; id: string; chain: string; task: string };
  /** The changed documents as Word and PDF exports, attached under the card so they can be read before deciding. */
  documents?: SharedFile[];
  /** Called when the user asks a question about this run. */
  ask: (question: string) => Promise<string>;
  thread?: ReplyTarget;
}

export interface FallbackRequest {
  runId: string;
  agent: string;
  task: string;
  resetsAt?: number;
  perRunCapUsd: number;
  dailyLeftUsd: number;
  thread?: ReplyTarget;
}

export type FallbackChoice = "wait" | "api" | "cancel";

/** One agent asking another to run, on a route the user has not trusted yet. */
export interface RequestCard {
  id: string;
  chain: string;
  hop: number;
  from: string;
  to: string;
  route: string;
  skill?: string;
  class: string;
  task: string;
  source: string;
  thread?: ReplyTarget;
  /** False on a request no roster route allows: the card then offers no "stop asking". */
  trustable?: boolean;
}

/** "trust" approves this request and trusts its route from now on. "reject" is the user's Not now, or expiry. */
export type RequestChoice = { choice: "approve" | "trust" | "reject"; by: string };

/**
 * A conversation in Slack: a channel name and the ts of the message that starts
 * the thread, or the terminal. Each card type takes one as `thread`, and is
 * pointed to from there, so the person reading the conversation sees it waiting.
 */
export interface ReplyTarget {
  channel: string;
  thread: string;
}

export interface Approver {
  /** The run's answer, in full, where the person asked. */
  reply(to: ReplyTarget, text: string): Promise<void>;
  /** A new top-level post, in Markdown; its thread is where the rest of the conversation goes. */
  post(channel: string, text: string): Promise<ReplyTarget | undefined>;
  /** A file attached where the person asked: a document export, or a run's file as it is on disk. */
  shareFile(to: ReplyTarget, file: SharedFile): Promise<void>;
  /** One line to the operator channel (#ops-log, or #team-log before the rename); `detail`, when given, goes in full in that line's thread. Never gated: the user need not read it. */
  log(text: string, detail?: string): Promise<void>;
  /** A post to #hq. */
  announce(text: string): Promise<void>;
  /** A Class C action inside a run: the run waits on the answer. */
  approveAction(req: ActionRequest): Promise<Verdict>;
  /** A finished run's changes: land them on the approved branch or discard them. */
  approveDiff(req: DiffRequest): Promise<Verdict>;
  /** The subscription's usage limit was hit. */
  chooseFallback(req: FallbackRequest): Promise<FallbackChoice>;
  /** An agent asks another to run: start it, start it and trust the route, or refuse. */
  approveRequest(req: RequestCard): Promise<RequestChoice>;
  /**
   * A question in a thread, with a button per answer. Nothing waits on it: a
   * click arrives as the user's reply in that thread, as if they had typed the
   * answer, and resumes the conversation. The user can also just write a reply.
   */
  ask(to: ReplyTarget, question: string, options: string[]): Promise<void>;
}
