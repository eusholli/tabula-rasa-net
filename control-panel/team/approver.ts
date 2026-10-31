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

export interface Approver {
  /** One line to #team-log. */
  log(text: string): Promise<void>;
  /** A post to #hq. */
  announce(text: string): Promise<void>;
  /** A Class C action inside a run: the run waits on the answer. */
  approveAction(req: ActionRequest): Promise<Verdict>;
  /** A finished run's changes: land them on the approved branch or discard them. */
  approveDiff(req: DiffRequest): Promise<Verdict>;
  /** The subscription's usage limit was hit. */
  chooseFallback(req: FallbackRequest): Promise<FallbackChoice>;
}
