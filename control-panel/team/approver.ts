/**
 * Where a run's questions go. Slack in production (slack.ts); the terminal for
 * a local dry run (cli.ts). The runner knows nothing about either.
 */

export type Verdict = "approve" | "reject";

export interface ActionRequest {
  runId: string;
  agent: string;
  title: string;
  /** The exact command or call, shown verbatim on the card. */
  detail: string;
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
  /** The changed text files as they are in the worktree, attached under the card so they can be read before deciding. */
  files?: { path: string; content: string }[];
  /** Called when the user asks a question about this run. */
  ask: (question: string) => Promise<string>;
}

export interface FallbackRequest {
  runId: string;
  agent: string;
  task: string;
  resetsAt?: number;
  perRunCapUsd: number;
  dailyLeftUsd: number;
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
}

/** "trust" approves this request and trusts its route from now on. Expiry is "reject". */
export type RequestChoice = { choice: "approve" | "trust" | "reject"; by: string };

/** Where a person asked for the work: a Slack channel name and the message's ts, or the terminal. */
export interface ReplyTarget {
  channel: string;
  thread: string;
}

export interface Approver {
  /** The run's answer, in full, where the person asked. */
  reply(to: ReplyTarget, text: string): Promise<void>;
  /** A file from the run's worktree, exactly as it is on disk, where the person asked. */
  shareFile(to: ReplyTarget, relPath: string, content: string): Promise<void>;
  /** One line to #team-log; `detail`, when given, goes in full in that line's thread. */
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
}
