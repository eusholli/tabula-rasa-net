import type { AskSpec } from "./ask.ts";
import type { Actor } from "./identity.ts";

/**
 * Where a run's questions go. In production, surfaces.ts: a conversation on the
 * panel's Team page is answered there (web.ts) and one in Slack in Slack, while
 * every card goes to Slack's #approvals (slack.ts). The terminal for a local dry
 * run (cli.ts). The runner knows nothing about any of them.
 */

/**
 * The channel name of a conversation on the panel's Team page. A Slack channel name cannot hold
 * "@", so this never collides with one (the web agent's own channel is called web).
 */
export const WEB = "@panel";

/** A conversation on the panel, not in Slack. */
export function isWeb(to: ReplyTarget | undefined): boolean {
  return to?.channel === WEB;
}

/**
 * Who a card is for, shown as its opening line, so an approver reading #approvals knows whose
 * request it is. A card from a panel conversation has no thread in Slack to point to, so it also
 * quotes what was asked.
 */
export interface CardOrigin {
  requester?: Actor;
  /** The words that started the turn, quoted on a card from the panel. */
  words?: string;
}

export type Verdict = "approve" | "reject";
/**
 * What a question asked from a card revised. Every card that offers Ask rewrites the parts that
 * describe the change from it, so the card always shows what its Approve does.
 */
export interface Revision {
  agent: string;
  asked: { by: string; words: string };
  /** The agent's account of the change as it now stands. */
  summary: string;
  /** The change in full against what is approved, for a card that shows changed lines. */
  diff?: string;
  /** The check run again on the revision, for a card that shows one. */
  review?: string;
  /** Every file the change now touches. */
  files?: string[];
  /** Documents the revision made new versions of, offered again in the card's thread. */
  documents?: DocOffer[];
}
/** An answer to a question on a card, and the revision when the agent changed the work. */
export type AskAnswer = string | { text: string; revision?: Revision };

/** Where a question on a waiting change came from: the card's own thread, or the conversation the work came from. */
export type AskVia = "card" | "thread";
/** A verdict and who gave it: a Slack member id, "expiry" when nobody decided in time, or "operator" from the command line. */
export interface Decision {
  verdict: Verdict;
  by: string;
  /** Why it was turned down, when the approver used Reject with reason. */
  reason?: string;
}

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

/**
 * Where an offered file lives, resolved when the user taps: a library version
 * (read through the registry, so a card outlives a restart), or a file the
 * runtime held in its outbox because the run's worktree is removed when it ends.
 */
export type OfferRef = { doc: string; v: number } | { held: string };

/** One format on a document card: what the button says and how big the download is. */
export interface OfferFile {
  kind: "docx" | "pdf" | "file";
  /** The button's word for it: Word, PDF, Download. */
  label: string;
  /** Bytes, shown on the button so the user knows the cost before tapping. */
  size: number;
}

/**
 * A document offered on a card instead of uploaded: the user taps the format
 * they want, and only that file is sent. Nothing is downloaded until they do.
 */
export interface DocOffer {
  title: string;
  /** What changed in this version, in one plain sentence. */
  note?: string;
  files: OfferFile[];
  ref: OfferRef;
  /** The document's page in the panel's library, where the console has a public address. */
  libraryUrl?: string;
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
  origin?: CardOrigin;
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
  /** The changed documents, offered on cards under the card so the user can download one to read before deciding. */
  documents?: DocOffer[];
  /**
   * Called when someone asks a question in the card's thread. It goes to the agent that made the
   * change, which answers in the conversation the work came from and may revise; a revision
   * rewrites the card.
   */
  ask: (question: string, from?: Actor, via?: AskVia) => Promise<AskAnswer>;
  thread?: ReplyTarget;
  origin?: CardOrigin;
}

/**
 * Someone who is not an approver agreed to a conversation's changes. Approve saves exactly what
 * the conversation held when they asked; Reject leaves it held.
 */
export interface SaveRequest {
  runId: string;
  agent: string;
  /** The agent's one-line account of the changes. */
  summary: string;
  files: string[];
  /** The requests that made the held changes, oldest first, each with who asked. */
  asks?: { by: string; words: string }[];
  /** The diff of what Approve saves, shown in part on the card and in full in its thread. */
  diff?: string;
  /** The changed documents, offered in the card's thread. */
  documents?: DocOffer[];
  /** A question asked in the card's thread, answered by the agent in the conversation the save came from. */
  ask?: (question: string, from?: Actor) => Promise<AskAnswer>;
  /**
   * The card hands over how to rewrite itself. The runtime calls it whenever the held work moves
   * while the card waits, from a question on the card or from the conversation itself.
   */
  onRevise?: (revise: (r: Revision) => Promise<void>) => void;
  thread?: ReplyTarget;
  origin?: CardOrigin;
}

export interface FallbackRequest {
  runId: string;
  agent: string;
  task: string;
  resetsAt?: number;
  perRunCapUsd: number;
  thread?: ReplyTarget;
  origin?: CardOrigin;
}

export type FallbackChoice = "wait" | "api" | "cancel";

/** A person over today's budget, asking for more (budget.ts, team.ts). */
export interface BudgetRequest {
  /** The card's id, kept in the day's state so a restart raises the same request again. */
  id: string;
  /** Who is asking. */
  requester: Actor;
  spent: number;
  limit: number;
  /** The agent and the words of the message that hit the limit. */
  agent: string;
  words?: string;
  onPanel: boolean;
  /** The reset, epoch ms: the card is closed there if nobody decided. */
  expiresAt: number;
  /** How many approvers there are: the only one may decide their own request (D7). */
  approverCount: number;
}

export type BudgetChoice =
  | { choice: "grant"; amount: number; by: string }
  | { choice: "refuse"; by: string; reason?: string }
  /** Closed without a decision: at the reset, or by the runtime. */
  | { choice: "closed" };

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
  /** A card offering a document where the person asked: they tap Word, PDF or both, and only that is sent. */
  offerDocument(to: ReplyTarget, offer: DocOffer): Promise<void>;
  /** One line to the operator channel (#ops-log, or #team-log before the rename); `detail`, when given, goes in full in that line's thread. Never gated: the user need not read it. */
  log(text: string, detail?: string): Promise<void>;
  /** A post to #hq. */
  announce(text: string): Promise<void>;
  /** A Class C action inside a run: the run waits on the answer. */
  approveAction(req: ActionRequest): Promise<Verdict>;
  /** A finished run's changes: land them on the approved branch or discard them. */
  approveDiff(req: DiffRequest): Promise<Decision>;
  /** The subscription's usage limit was hit. */
  chooseFallback(req: FallbackRequest): Promise<FallbackChoice>;
  /** A save someone who may not approve asked for in a conversation. Nothing waits on it in the run. */
  approveSave(req: SaveRequest): Promise<Decision>;
  /** A person over today's budget asks for more. Without it, budgets are off on this surface. */
  approveBudget?(req: BudgetRequest): Promise<BudgetChoice>;
  /** Ends a budget card nobody decided, with a note on it ("Expired at reset"). */
  closeBudget?(id: string, note: string): Promise<void>;
  /**
   * One AskUserQuestion call in a thread, posted as one message. Nothing waits on it: one question
   * with one answer is a button per option and a tap is the reply; several answers or several
   * questions are a form sent once with every answer (ask.ts, answerText). Either arrives as the
   * user's reply in that thread and resumes the conversation. The user can also just write a reply.
   */
  ask(to: ReplyTarget, spec: AskSpec): Promise<void>;
  /**
   * A run started or stopped working in this conversation. The panel shows the agent at work
   * until it stops; Slack has its own "Working on it" line and ignores this.
   */
  working?(to: ReplyTarget, agent: string, busy: boolean): Promise<void>;
  /** A save in this thread goes to an approver: a card is coming, so nothing waiting on the save gives up at the turn's end. */
  saveRequested?(to: ReplyTarget): void;
}
