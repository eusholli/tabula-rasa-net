import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bolt from "@slack/bolt";
import { isWeb, type CardOrigin } from "./approver.ts";
import { splitReview } from "./review-text.ts";
import { approvesSlack, isEmailEntry, resolveApprovers } from "./approvers.ts";
export { splitReview };
import { label, samePerson } from "./identity.ts";
import type { ActionRequest, Approver, AskAnswer, AskVia, BudgetChoice, BudgetRequest, Decision, DiffRequest, DocOffer, FallbackChoice, FallbackRequest, ReplyTarget, Revision, SaveRequest, SharedFile, Verdict } from "./approver.ts";
import { copy } from "./copy.ts";
import { diffLanding, type PublishMode } from "./landing-text.ts";
import { forReader } from "./reader-context.ts";
import { findDoc } from "./documents.ts";
import { heldFile } from "./outbox.ts";
import { docName } from "./reader.ts";
import { INBOX, RETURN_LIMIT, storedName } from "./returns.ts";
import { addWaiting, answeredIn, dropWaiting, questionOpen } from "./status.ts";
import { answerText, askSummary, gateSpec, isSimple, MAX_OPTIONS, type AskSpec } from "./ask.ts";
import type { Actor } from "./identity.ts";
import { emailOf, resolve as resolveEmail } from "./people.ts";

const { App, LogLevel } = bolt;

/**
 * The Slack gateway, in Socket Mode: the runtime opens an outbound websocket to
 * Slack, so nothing listens on a public port and the same code runs on the
 * MacBook and on the VPS behind its firewall.
 *
 * Cards are Block Kit messages in #approvals. A button click resolves the
 * promise a run is parked on, then the card is rewritten to say who decided, so
 * the channel reads as a record rather than a list of open buttons.
 *
 * Every word bound for the user leaves through the reader gate (reader.ts,
 * reader-context.ts): no paths, tags, codes, ids or agent ids reach them. The
 * one exception is the operator channel, #ops-log (#team-log before the
 * rename), which keeps the run ids, costs, routes and commands, and which the
 * user need never read.
 */

type Block = Record<string, unknown>;

/** A card's life, for the audit log and the panel (surfaces.ts). */
export interface CardEvent {
  id: string;
  what: string;
  thread?: ReplyTarget;
  origin?: CardOrigin;
  /** A save card: turned down, the changes stay held in the conversation. */
  held?: boolean;
  /** The decisions its buttons offer ("reason" is Reject with a reason), for the panel's inline buttons. */
  choices?: string[];
}

/** A card's choices that are decisions: Ask opens a thread and a Custom amount a form, so neither counts. */
export function choicesOf(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type !== "actions") continue;
    for (const el of (b as { elements?: { value?: string }[] }).elements ?? []) {
      const c = String(el.value ?? "").split("|")[1];
      if (c && c !== "ask" && c !== "custom") out.push(c);
    }
  }
  return out;
}

/** Who decided, as the Slack card names them: a member as a mention, a panel login by email. */
export function deciderOnCard(user: string): string {
  return /^[UW][A-Z0-9]+$/.test(user) ? `<@${user}>` : copy.decidedOnThePanel(user);
}

export interface CardHooks {
  raised?(e: CardEvent): void | Promise<void>;
  decided?(e: CardEvent & { value: string; by: string; reason?: string }): void | Promise<void>;
  /** A question or reply is revising the card: nobody may decide it until the new version is up. */
  revising?(e: CardEvent): void | Promise<void>;
  /** The revision is done (or failed): the card can be decided again, on its latest version. */
  revised?(e: CardEvent): void | Promise<void>;
}

/** What a card's buttons came to: the choice, who made it (empty on expiry), and any reason given. */
export interface CardResult {
  value: string;
  user: string;
  reason?: string;
}

export interface InboundMessage {
  channelName: string;
  text: string;
  user: string;
  ts: string;
  /** Set when the message is a reply in a thread: the thread's first message. */
  threadTs?: string;
  /** Files the user attached, downloaded to this machine. */
  files?: { name: string; path: string }[];
  /** The document an upload from the panel was made against. */
  docHint?: { id: string; v?: number };
  /** Who wrote it, by email where known (identity.ts). Absent only in old tests; read as the Slack member `user`. */
  from?: Actor;
  /** A reply that failed to reach the agent as a revision, queued to run as an ordinary turn instead. */
  notOnCard?: boolean;
}

/** A file attached to a Slack message, as the event carries it. */
interface SlackFile {
  name?: string;
  size?: number;
  url_private_download?: string;
  url_private?: string;
}

const MAX_SECTION = 2900;
/** Slack takes 12,000 characters of markdown blocks per message. */
const MAX_MARKDOWN = 11_000;

/** The markdown block shows `:x:` as text, so the runtime's own shortcodes go out as the characters. */
const EMOJI: Record<string, string> = {
  raised_hand: "✋", x: "❌", no_entry: "⛔", incoming_envelope: "📨", warning: "⚠️", hourglass: "⌛",
  white_check_mark: "✅", octagonal_sign: "🛑", thread: "🧵", arrow_forward: "▶️", checkered_flag: "🏁", lock: "🔒", unlock: "🔓",
};
export function emoji(text: string): string {
  return text.replace(/:([a-z_]+):/g, (m, name: string) => EMOJI[name] ?? m);
}

/** At most n characters, cut at a word and marked, never mid-word. */
export function clip(text: string, n: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  return `${cut.slice(0, cut.lastIndexOf(" ") > n / 2 ? cut.lastIndexOf(" ") : n).replace(/[\s,.;:(]+$/, "")}…`;
}

/** Splits text into pieces of at most `max` characters, at a line break where one is near. */
export function chunks(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const nl = rest.lastIndexOf("\n", max);
    const cut = nl > max / 2 ? nl : max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, "");
  }
  if (rest.length) out.push(rest);
  return out;
}

/** A reply under the person's message, or a top-level post when there is no message to answer (a scheduled run's post_to). */
function thread(to: ReplyTarget): { thread_ts?: string } {
  return to.thread ? { thread_ts: to.thread } : {};
}

/**
 * Slack escapes &, < and > in message text, so "intel->strategist" arrives as
 * "intel-&gt;strategist". Links and mentions arrive as <url|label> and <@U123>,
 * which are kept as Slack sent them.
 */
export function slackText(text: string): string {
  return text.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
}


function section(text: string): Block {
  return { type: "section", text: { type: "mrkdwn", text: text.length > MAX_SECTION ? `${text.slice(0, MAX_SECTION)}…` : text } };
}

/** The form behind Reject with reason: one optional text box. Its id is the card's. */
export function reasonForm(id: string, words = { title: copy.reasonTitle, label: copy.reasonLabel, submit: copy.reasonSubmit }): Block {
  return {
    type: "modal",
    callback_id: "team_reason",
    private_metadata: id,
    title: { type: "plain_text", text: words.title },
    submit: { type: "plain_text", text: words.submit },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      {
        type: "input",
        block_id: "reason",
        optional: true,
        label: { type: "plain_text", text: words.label },
        hint: { type: "plain_text", text: copy.reasonHint },
        element: { type: "plain_text_input", action_id: "text", multiline: true, max_length: 1000 },
      },
    ],
  };
}

/** The form behind a budget card's Custom amount: one number. Its id is the card's. */
export function amountForm(id: string): Block {
  return {
    type: "modal",
    callback_id: "team_budget_amount",
    private_metadata: id,
    title: { type: "plain_text", text: copy.budgetAmountTitle },
    submit: { type: "plain_text", text: copy.budgetAmountSubmit },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      {
        type: "input",
        block_id: "amount",
        label: { type: "plain_text", text: copy.budgetAmountLabel },
        hint: { type: "plain_text", text: copy.budgetAmountHint },
        element: { type: "plain_text_input", action_id: "usd", max_length: 10 },
      },
    ],
  };
}

/** The most one Custom amount grants, so a slip of the keyboard cannot grant thousands. */
export const MAX_GRANT_USD = 500;

/** A Custom amount as typed ("12", "$12.50"), or null when it is not a sensible grant. */
export function parseGrant(raw: string): number | null {
  const m = raw.trim().match(/^\$?\s*(\d+(?:\.\d{1,2})?)$/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= MAX_GRANT_USD ? n : null;
}

/** A budget card's button value as a grant: +$5, +$10, double today's budget, or a typed amount. */
export function grantOf(choice: string, limit: number): number | null {
  if (choice === "grant5") return 5;
  if (choice === "grant10") return 10;
  if (choice === "double") return Math.max(1, Math.round(limit * 100) / 100);
  const m = choice.match(/^grant:(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1]) : null;
}

/**
 * The added and removed lines of a diff, without its headers, for a card. Documents are named
 * on the card, so the file headers would only show the reader paths.
 */
export function changedLines(diff: string, max: number): { shown: string; more: number } {
  const lines = diff.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)( |$)/.test(l));
  return { shown: lines.slice(0, max).join("\n").replace(/```/g, "ˋˋˋ"), more: Math.max(0, lines.length - max) };
}

function buttons(id: string, items: { label: string; value: string; style?: "primary" | "danger" }[]): Block {
  return {
    type: "actions",
    block_id: `team:${id}`,
    elements: items.map((b) => ({
      type: "button",
      text: { type: "plain_text", text: b.label },
      action_id: `team_${b.value}`,
      value: `${id}|${b.value}`,
      ...(b.style ? { style: b.style } : {}),
    })),
  };
}

// ---- document cards ------------------------------------------------------------------

/** A file size as a person reads it on a phone: 48 KB, 1.2 MB. */
/** Block Kit's own limits on an option in a checkbox or radio group. */
const OPTION_TEXT = 75;

/**
 * The blocks for one AskUserQuestion call, its words already gated. One question with one answer is
 * a button per option, and a tap is the reply. Anything else is a form: each question with a checkbox
 * group (multiSelect) or a radio group, and one Send button, whose value names each question so
 * the reply can say which answer is which without the runtime remembering the message.
 */
export function askBlocks(spec: AskSpec): Block[] {
  const hint: Block = { type: "context", block_id: "ask_hint", elements: [{ type: "mrkdwn", text: copy.askOwnWords }] };
  if (isSimple(spec)) {
    const q = spec.questions[0];
    const blocks: Block[] = [section(q.question)];
    const described = q.options.filter((o) => o.description);
    if (described.length) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: clip(described.map((o) => `*${o.label}*: ${o.description}`).join("\n"), MAX_SECTION) }] });
    if (q.options.length) {
      blocks.push({
        type: "actions",
        elements: q.options.slice(0, MAX_OPTIONS).map((o, i) => ({ type: "button", action_id: `thread_answer_${i}`, text: { type: "plain_text", text: clip(o.label, 75) }, value: o.label.slice(0, 1900) })),
      });
    }
    blocks.push(hint);
    return blocks;
  }
  const blocks: Block[] = [];
  spec.questions.forEach((q, i) => {
    blocks.push(section(q.multiSelect ? `${q.question}\n_${copy.askChooseAny}_` : q.question));
    const options = q.options.slice(0, MAX_OPTIONS).map((o, n) => ({
      text: { type: "mrkdwn", text: clip(o.label, OPTION_TEXT) },
      value: String(n),
      ...(o.description ? { description: { type: "mrkdwn", text: clip(o.description, OPTION_TEXT) } } : {}),
    }));
    if (options.length) blocks.push({ type: "actions", block_id: `ask_q${i}`, elements: [{ type: q.multiSelect ? "checkboxes" : "radio_buttons", action_id: `thread_pick_${i}`, options }] });
  });
  const names = spec.questions.map((q) => clip(q.header || q.question, 100));
  const labels = spec.questions.map((q) => q.options.slice(0, MAX_OPTIONS).map((o) => clip(o.label, 100)));
  let value = JSON.stringify({ names, labels });
  if (value.length > 1900) value = JSON.stringify({ names: names.map((n) => clip(n, 40)), labels: labels.map((l) => l.map((x) => clip(x, 40))) });
  blocks.push({ type: "actions", block_id: "ask_send", elements: [{ type: "button", action_id: "thread_submit", style: "primary", text: { type: "plain_text", text: copy.askSend }, value }] });
  blocks.push(hint);
  return blocks;
}

type PickState = Record<string, Record<string, { selected_options?: { value?: string }[]; selected_option?: { value?: string } | null }>>;

/**
 * The reply a Send press makes, from the button's value and what the person ticked, or the
 * questions still without an answer.
 */
export function formAnswer(value: string, state: PickState | undefined): { text: string } | { missing: string[] } {
  let parsed: { names?: string[]; labels?: string[][] } = {};
  try {
    parsed = JSON.parse(value) as typeof parsed;
  } catch {
    return { missing: [] };
  }
  const names = parsed.names ?? [];
  const labels = parsed.labels ?? [];
  const picks = names.map((_, i) => {
    const got = state?.[`ask_q${i}`]?.[`thread_pick_${i}`];
    const values = got?.selected_options?.map((o) => o.value) ?? (got?.selected_option?.value !== undefined ? [got.selected_option.value] : []);
    return values.map((v) => labels[i]?.[Number(v)]).filter((x): x is string => !!x);
  });
  const missing = names.filter((_, i) => (labels[i]?.length ?? 0) > 0 && !picks[i].length);
  if (missing.length) return { missing };
  return { text: answerText({ questions: names.map((n, i) => ({ question: n, options: (labels[i] ?? []).map((label) => ({ label })) })) }, picks) };
}

export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What each button sends, in words, for the line the card gains once it has. */
const KIND_WORDS: Record<string, string> = { docx: "Word", pdf: "PDF", both: "Word and PDF", file: "The file" };

/** A card's reference in a button value: d:<doc id>:<version> or h:<outbox token>. Doc ids are [a-z0-9-]. */
export function encodeRef(ref: DocOffer["ref"]): string {
  return "doc" in ref ? `d:${ref.doc}:${ref.v}` : `h:${ref.held}`;
}

/**
 * What a tap on a document card sends, read from disk at the moment of the tap,
 * so a card works after a restart. A version the user turned down is never sent
 * (the library hides it), and a file that has gone says so rather than failing.
 */
export function resolveOffer(ref: string, kind: string): { files: SharedFile[] } | { rejected: true } | { gone: true } {
  const [tag, a, b] = ref.split(":");
  if (tag === "h") {
    const f = kind === "file" && a ? heldFile(a) : undefined;
    return f && fs.existsSync(f.path) ? { files: [{ name: f.name, path: f.path }] } : { gone: true };
  }
  if (tag !== "d" || !a || !b) return { gone: true };
  const entry = findDoc(a);
  const ver = entry?.versions.find((x) => x.v === Number(b));
  if (!entry || !ver) return { gone: true };
  if (ver.status === "rejected") return { rejected: true };
  const kinds = kind === "both" ? ["docx", "pdf"] : [kind];
  const files = kinds
    .map((k) => ver.files.find((f) => f.kind === k))
    .filter((f): f is NonNullable<typeof f> => !!f && fs.existsSync(f.path))
    .map((f) => ({ name: f.name, title: entry.title, path: f.path }));
  return files.length ? { files } : { gone: true };
}

/** What a document card's tap carries from Slack. */
export interface DocTapBody {
  user?: { id?: string };
  channel?: { id?: string };
  message?: { ts?: string; thread_ts?: string; blocks?: Block[] };
}

/**
 * The card after a tap: the buttons for what was sent go, and so does Both, so
 * what is left is what the user has not had yet. The library link stays.
 */
export function afterTap(blocks: Block[], kind: string, line: string): Block[] {
  const sent = kind === "both" ? ["doc_docx", "doc_pdf", "doc_both"] : kind === "rejected" ? ["doc_docx", "doc_pdf", "doc_both", "doc_file"] : [`doc_${kind}`, "doc_both"];
  const kept = blocks
    .map((b) => (b.type === "actions" ? { ...b, elements: ((b.elements as Block[]) ?? []).filter((e) => !sent.includes(String(e.action_id))) } : b))
    .filter((b) => b.type !== "actions" || (b.elements as Block[]).length > 0);
  return [...kept, { type: "context", elements: [{ type: "mrkdwn", text: line }] }];
}

/**
 * The cards a run is parked on. Each wait ends on a click or, when nobody
 * decides within the expiry, on its fallback value (Reject, or Cancel for the
 * usage-limit card), so a forgotten card never holds a run and its locks forever.
 */
export class CardWaits {
  private open = new Map<string, { settle: (value: string, user: string, reason?: string) => void; timer: NodeJS.Timeout }>();

  constructor(
    private expiryMs: number,
    private onExpire: (id: string) => void,
  ) {}

  /** `ms` overrides the expiry for this card: a budget card ends at the reset. */
  wait(id: string, fallback: string, ms = this.expiryMs): Promise<CardResult> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.settle(id, fallback, "")) return;
        this.onExpire(id);
      }, Math.min(Math.max(ms, 1000), 2_147_000_000));
      this.open.set(id, { settle: (value, user, reason) => resolve({ value, user, ...(reason?.trim() ? { reason: reason.trim() } : {}) }), timer });
    });
  }

  has(id: string): boolean {
    return this.open.has(id);
  }

  /** Ends a wait. False when it already ended, by a click or by expiry. */
  settle(id: string, value: string, user: string, reason?: string): boolean {
    const w = this.open.get(id);
    if (!w) return false;
    this.open.delete(id);
    clearTimeout(w.timer);
    w.settle(value, user, reason);
    return true;
  }
}

export class SlackApprover implements Approver {
  private app: InstanceType<typeof App>;
  private waits: CardWaits;
  /** Card id -> where the card is and what it was for, so an expired card can be rewritten and logged. */
  private cards = new Map<string, { ts?: string; what: string; blocks: Block[]; fallback: string; thread?: ReplyTarget; budget?: { requester: Actor; limit: number; approverCount: number } }>();
  /** Card ts -> question handler, for "Ask" threads. */
  private askable = new Map<string, (q: string, from?: Actor, via?: AskVia) => Promise<AskAnswer>>();
  /** The ids of open diff cards: the cards a reply in their own conversation revises (inbound.ts). */
  private diffs = new Set<string>();
  /** Cards being revised, by id, with how many revisions are under way: none of them may be decided meanwhile. */
  private revising = new Map<string, number>();
  /** Per card that offers Ask: the blocks describing its change, rebuilt from a revision. Each block carries a block_id. */
  private revisers = new Map<string, (r: Revision) => Promise<{ blocks: Block[]; what?: string }>>();
  private byName = new Map<string, string>();
  private byId = new Map<string, string>();
  /** The operator channel's name: ops-log once the roster has it, team-log until then. */
  private ops: string;
  private botToken: string;

  constructor(
    tokens: { bot: string; app: string },
    channels: Record<string, string>,
    private approvers: string[],
    private onMessage: (m: InboundMessage) => Promise<string | null>,
    readonly expiryHours = 72,
    private mode: PublishMode = { publish: "none", publishWebsite: "main" },
  ) {
    for (const [name, id] of Object.entries(channels)) {
      this.byName.set(name, id);
      this.byId.set(id, name);
    }
    this.ops = this.byName.has("ops-log") ? "ops-log" : "team-log";
    this.botToken = tokens.bot;
    this.waits = new CardWaits(expiryHours * 3_600_000, (id) => void this.expire(id));
    this.app = new App({ token: tokens.bot, appToken: tokens.app, socketMode: true, logLevel: LogLevel.WARN });

    this.app.action(/^team_/, async ({ ack, body, action }) => {
      await ack();
      const value = (action as { value?: string }).value ?? "";
      const [id, choice] = value.split("|");
      const user = (body as { user?: { id?: string } }).user?.id ?? "someone";
      const open = this.waits.has(id);
      const msg = (body as { message?: { ts?: string; blocks?: Block[] }; channel?: { id?: string } });
      if (choice !== "ask" && !approvesSlack(this.approvers, user)) {
        if (msg.channel?.id) {
          await this.app.client.chat.postEphemeral({ channel: msg.channel.id, user, text: copy.onlyApprovers });
        }
        return;
      }
      if (choice !== "ask" && this.revising.has(id)) {
        if (msg.channel?.id) await this.app.client.chat.postEphemeral({ channel: msg.channel.id, user, text: copy.cardBeingRevised }).catch(() => {});
        return;
      }
      if (choice !== "ask" && !open && msg.channel?.id && msg.message?.ts) {
        // A card from before a restart: the run it belonged to is gone.
        await this.app.client.chat.update({
          channel: msg.channel.id,
          ts: msg.message.ts,
          text: copy.restartedCard,
          blocks: [
            ...(msg.message.blocks ?? []).filter((b) => b.type !== "actions"),
            { type: "context", elements: [{ type: "mrkdwn", text: copy.restartedCardNote }] },
          ] as never,
        });
        return;
      }
      if (choice === "ask") {
        if (msg.channel?.id && msg.message?.ts) {
          await this.app.client.chat.postMessage({
            channel: msg.channel.id,
            thread_ts: msg.message.ts,
            text: copy.askHere,
          });
        }
        return;
      }
      // A budget request: no approver decides their own while another approver can (D7).
      const budget = this.cards.get(id)?.budget;
      if (budget && budget.approverCount > 1 && samePerson({ surface: "slack", slackId: user, email: emailOf(user) }, budget.requester)) {
        if (msg.channel?.id) await this.app.client.chat.postEphemeral({ channel: msg.channel.id, user, text: copy.budgetNotYourOwn });
        return;
      }
      if (choice === "reason") {
        // Nothing is decided until the form is sent; closing it leaves the card open.
        const trigger = (body as { trigger_id?: string }).trigger_id;
        const words = budget ? { title: copy.budgetRefuseTitle, label: copy.budgetRefuseLabel, submit: copy.budgetRefuseTitle } : undefined;
        if (trigger) await this.app.client.views.open({ trigger_id: trigger, view: reasonForm(id, words) as never });
        return;
      }
      if (choice === "custom") {
        const trigger = (body as { trigger_id?: string }).trigger_id;
        if (trigger) await this.app.client.views.open({ trigger_id: trigger, view: amountForm(id) as never });
        return;
      }
      await this.decide(id, choice, user, msg.channel?.id, msg.message?.ts, msg.message?.blocks);
    });

    // Reject with reason: the form's answer decides the card as a Reject, carrying the reason.
    this.app.view("team_reason", async ({ ack, body, view }) => {
      await ack();
      const user = body.user?.id ?? "someone";
      if (!approvesSlack(this.approvers, user)) return;
      const id = view.private_metadata;
      const card = this.cards.get(id);
      const reason = (view.state.values as Record<string, Record<string, { value?: string | null }>>).reason?.text?.value ?? "";
      await this.decide(id, card?.budget ? "refuse" : "reject", user, this.channel("approvals"), card?.ts, card?.blocks, reason);
    });

    // A budget card's Custom amount: a number the form checks before it closes.
    this.app.view("team_budget_amount", async ({ ack, body, view }) => {
      const raw = (view.state.values as Record<string, Record<string, { value?: string | null }>>).amount?.usd?.value ?? "";
      const n = parseGrant(raw);
      if (n === null) {
        await ack({ response_action: "errors", errors: { amount: copy.budgetAmountBad(MAX_GRANT_USD) } } as never);
        return;
      }
      await ack();
      const user = body.user?.id ?? "someone";
      if (!approvesSlack(this.approvers, user)) return;
      const id = view.private_metadata;
      const card = this.cards.get(id);
      await this.decide(id, `grant:${n}`, user, this.channel("approvals"), card?.ts, card?.blocks);
    });

    // A document card: the tap sends that format into the card's thread. Not a decision, so
    // anyone in the thread may tap, nothing waits on it, and it never expires.
    this.app.action(/^doc_/, async ({ ack, body, action }) => {
      await ack();
      await this.docTap(action as { action_id?: string; value?: string }, body as DocTapBody);
    });

    // An answer button under a question (ask): the click is the user's reply in that thread.
    this.app.action(/^thread_answer_/, async ({ ack, body, action }) => {
      await ack();
      const value = (action as { value?: string }).value ?? "";
      const b = body as { user?: { id?: string }; channel?: { id?: string }; message?: { ts?: string; thread_ts?: string; blocks?: Block[] }; actions?: { action_ts?: string }[] };
      const channelId = b.channel?.id;
      const name = channelId ? this.nameOf(channelId) : undefined;
      const thread = b.message?.thread_ts ?? b.message?.ts;
      const user = b.user?.id;
      if (!channelId || !name || !thread || !user || !value) return;
      await this.answerAsk({ channelId, name, thread, user, message: b.message!, actionTs: b.actions?.[0]?.action_ts }, value);
    });

    // A tick in a question's checkbox or radio group: Slack sends every one, and nothing happens until Send.
    this.app.action(/^thread_pick_/, async ({ ack }) => {
      await ack();
    });

    // Send under a form of questions: every answer goes as one reply in that thread.
    this.app.action("thread_submit", async ({ ack, body, action }) => {
      await ack();
      const value = (action as { value?: string }).value ?? "";
      const b = body as { user?: { id?: string }; channel?: { id?: string }; message?: { ts?: string; thread_ts?: string; blocks?: Block[] }; actions?: { action_ts?: string }[]; state?: { values?: PickState } };
      const channelId = b.channel?.id;
      const name = channelId ? this.nameOf(channelId) : undefined;
      const thread = b.message?.thread_ts ?? b.message?.ts;
      const user = b.user?.id;
      if (!channelId || !name || !thread || !user || !b.message?.ts) return;
      const got = formAnswer(value, b.state?.values);
      if ("missing" in got) {
        // The form stays as it is; only the person who pressed Send is told what is left.
        await this.app.client.chat.postEphemeral({ channel: channelId, user, thread_ts: thread, text: copy.askAnswerEvery(got.missing) }).catch(() => {});
        return;
      }
      await this.answerAsk({ channelId, name, thread, user, message: b.message, actionTs: b.actions?.[0]?.action_ts }, got.text);
    });

    this.app.message(async ({ message, say }) => {
      const m = message as { channel: string; text?: string; user?: string; ts: string; thread_ts?: string; bot_id?: string; subtype?: string; files?: SlackFile[] };
      // A file the user drops in is a message too: it may be a document they edited and sent back.
      // Slack marks it file_share, or, on newer clients, sends the files on an ordinary message.
      const shared = !!m.files?.length && (!m.subtype || m.subtype === "file_share");
      if (m.bot_id || (m.subtype && !shared) || (!m.text && !shared) || !m.user) return;
      if (m.thread_ts) answeredIn(m.thread_ts);
      if (m.thread_ts && this.askable.has(m.thread_ts) && m.text && !shared) {
        const ts = m.thread_ts;
        await this.reviseCard(ts, slackText(m.text), await this.person(m.user), "card", async (answer) => {
          for (const part of chunks(await this.toUser(answer), 3900)) await say({ text: part, thread_ts: ts });
        });
        return;
      }
      const name = this.nameOf(m.channel, (message as { channel_type?: string }).channel_type);
      if (!name || name === "approvals" || name === "team-log" || name === "ops-log") return;
      // A direct message reaches the team only from someone allowed to approve its work.
      if (name.startsWith("dm-") && !approvesSlack(this.approvers, m.user)) return;
      const files = shared ? await this.download(m.files!, m.ts) : undefined;
      const reply = await this.onMessage({ channelName: name, text: slackText(m.text ?? ""), user: m.user, ts: m.ts, threadTs: m.thread_ts, files, from: await this.person(m.user) });
      if (reply) await say({ text: await this.toUser(reply), thread_ts: m.thread_ts ?? m.ts });
    });
  }

  /**
   * Downloads what the user attached, with the bot's token (it needs files:read).
   * A file that fails, or is too large, is left out and logged; the message still goes through.
   */
  private async download(files: SlackFile[], ts: string): Promise<{ name: string; path: string }[]> {
    const dir = path.join(INBOX, "slack");
    fs.mkdirSync(dir, { recursive: true });
    const out: { name: string; path: string }[] = [];
    for (const f of files.slice(0, 3)) {
      const url = f.url_private_download ?? f.url_private;
      const name = f.name ?? "file";
      if (!url || (f.size ?? 0) > RETURN_LIMIT) continue;
      try {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${this.botToken}` } });
        const type = res.headers.get("content-type") ?? "";
        // Without files:read Slack answers with its sign-in page, not the file.
        if (!res.ok || /text\/html/.test(type)) throw new Error(`HTTP ${res.status} ${type}`);
        const p = path.join(dir, storedName(name, ts.replace(".", "")));
        fs.writeFileSync(p, Buffer.from(await res.arrayBuffer()));
        out.push({ name, path: p });
      } catch (e) {
        await this.log(`:warning: Could not download a file the user attached (${name}): ${(e as Error).message}. The app needs the files:read scope; reinstall it after adding it.`);
      }
    }
    return out;
  }

  async start(): Promise<void> {
    await this.app.start();
    await this.resolveApprovers();
    // Again daily, so an approver whose Slack email changed is found again without a restart.
    setInterval(() => void this.resolveApprovers(), 24 * 3_600_000).unref();
  }

  /**
   * Resolve the approvers now, so each is known on both surfaces from the first message: an id
   * entry to its email (for the panel), an email entry to its member id (for Slack's buttons). An
   * email Slack cannot find approves nobody on Slack; #ops-log hears it once per start.
   */
  async resolveApprovers(): Promise<void> {
    for (const id of this.approvers.filter((e) => !isEmailEntry(e))) {
      const email = (await this.person(id)).email;
      if (!email) console.log(`[team] approver ${id} has no email on record, so their saves on the panel raise a card.`);
    }
    const missing = await resolveApprovers(this.approvers, async (email) => {
      const r = await this.app.client.users.lookupByEmail({ email });
      return r.user?.id;
    });
    for (const email of missing) console.log(`[team] approver ${email}: Slack has no member with that email, so it approves nothing in Slack.`);
    if (missing.length && !this.missingWarned) {
      this.missingWarned = true;
      await this.log(`:warning: The roster's approvers include ${missing.join(", ")}, which Slack cannot find (a typo, a guest, or a hidden email, or the app lacks users:read.email). Until it is fixed that entry approves nothing in Slack; a Slack member id works instead.`).catch(() => {});
    }
  }

  private missingWarned = false;

  private scopeWarned = false;

  /**
   * Told when a card goes up and when it is decided or expires, with who decided (a member id,
   * or "expiry"). surfaces.ts writes the audit line and tells a panel conversation.
   */
  hooks: CardHooks = {};

  /** A Slack member as a person: their id, and their email once Slack has given it (people.ts). */
  async person(slackId: string): Promise<Actor & { surface: "slack" }> {
    const email = await resolveEmail(
      slackId,
      async (id) => ((await this.app.client.users.info({ user: id })).user?.profile?.email as string | undefined),
      (why) => {
        if (this.scopeWarned) return;
        this.scopeWarned = true;
        void this.log(`:warning: Requests are recorded by Slack member id, not email: the app cannot read profiles (${why}). Add users:read and users:read.email and reinstall it.`);
      },
    );
    return { surface: "slack", slackId, email };
  }

  async stop(): Promise<void> {
    await this.app.stop();
  }

  /**
   * The roster's name for a channel. A direct message to the team has none, so it is
   * named dm-<id> here, the first time it is seen, and is then answered like #hq.
   */
  private nameOf(id: string, type?: string): string | undefined {
    const known = this.byId.get(id);
    if (known) return known;
    if (type !== "im" && !id.startsWith("D")) return undefined;
    const name = `dm-${id}`;
    this.byId.set(id, name);
    this.byName.set(name, id);
    return name;
  }

  /** The reader gate, after the emoji shortcodes are turned into characters. */
  private toUser(text: string): Promise<string> {
    return forReader(emoji(text));
  }

  private channel(name: string): string {
    if (name === "team-log" || name === "ops-log") name = this.ops;
    if (name.startsWith("dm-")) return this.byName.get(name) ?? name.slice(3);
    const id = this.byName.get(name);
    if (!id) throw new Error(`roster.yaml has no Slack channel id for #${name}`);
    return id;
  }

  private async postIn(name: string, text: string, blocks?: Block[]): Promise<string | undefined> {
    const r = await this.app.client.chat.postMessage({ channel: this.channel(name), text, ...(blocks ? { blocks } : {}) });
    return r.ts;
  }

  /**
   * Posts a card to #approvals and parks on it until a click or the expiry. Each
   * section is gated; `ops`, when given, is the operator's record of the card
   * (run id, cost, command, route) and goes to the operator channel instead.
   */
  /** A card decided: the wait ends, and the card says what was chosen, by whom, and why when a reason was given. */
  private async decide(id: string, choice: string, user: string, channel?: string, ts?: string, blocks?: Block[], reason?: string): Promise<boolean> {
    const budget = this.cards.get(id)?.budget;
    // A card under revision shows no buttons; its new version is the one to decide.
    if (this.revising.has(id)) return false;
    if (!this.waits.settle(id, choice, user, reason)) return false;
    this.cards.delete(id);
    dropWaiting(id);
    if (!channel || !ts) return true;
    const kept = (blocks ?? []).filter((b) => b.type !== "actions");
    const labels: Record<string, string> = {
      approve: ":white_check_mark: Approved",
      reject: ":x: Rejected",
      wait: ":hourglass: Waiting for the reset",
      api: ":credit_card: Continuing at extra cost",
      cancel: ":x: Cancelled",
      refuse: ":x: Refused",
    };
    const grant = budget ? grantOf(choice, budget.limit) : null;
    if (grant !== null) labels[choice] = copy.budgetGrantedCard(grant);
    const line = copy.decidedCard(labels[choice] ?? choice, deciderOnCard(user), reason);
    await this.app.client.chat
      .update({ channel, ts, text: labels[choice] ?? choice, blocks: [...kept, { type: "context", elements: [{ type: "mrkdwn", text: line }] }] as never })
      .catch((e) => console.error(`[team] could not mark a decided card: ${(e as Error).message}`));
    this.askable.delete(ts);
    this.revisers.delete(ts);
    return true;
  }

  /**
   * An approver decided on the panel, inside the conversation the card was raised for. The caller
   * has checked the login approves (team.ts, approves); this checks the card is still open, belongs
   * to that conversation and offers the choice. The first decision wins on either surface.
   */
  /** The diff card that waits on this conversation's work, if one does. */
  private diffIn(thread: ReplyTarget): { id: string; ts: string; blocks: Block[] } | undefined {
    for (const id of this.diffs) {
      const c = this.cards.get(id);
      if (!c?.ts || !this.waits.has(id) || !c.thread) continue;
      if (c.thread.channel === thread.channel && c.thread.thread === thread.thread) return { id, ts: c.ts, blocks: c.blocks };
    }
    return undefined;
  }

  /** Whether this conversation's work waits on a diff card: a reply there then revises it. */
  waitsOnDiff(thread: ReplyTarget): boolean {
    return !!this.diffIn(thread);
  }

  /**
   * A reply in the conversation while its change waits on a card. It goes to the agent that made the
   * change, in the same run and session, as a question from the card's thread does; the agent answers
   * in the conversation, a revision rewrites the card, and Approve then saves the latest. False when
   * no card waits there any more.
   */
  async reviseFromThread(thread: ReplyTarget, words: string, from: Actor): Promise<boolean> {
    const card = this.diffIn(thread);
    if (!card || !this.askable.has(card.ts)) return false;
    await this.reviseCard(card.ts, words, from, "thread", (text) =>
      this.reply({ channel: "approvals", thread: card.ts }, text).catch((e) => console.error(`[team] could not post a revision on its card: ${(e as Error).message}`)),
    );
    return true;
  }

  /**
   * One question or reply on a card, from its thread in #approvals or from the conversation. The
   * card is withdrawn while the agent works: its buttons go, a line says it is being revised, and
   * no surface may decide it. When the work is done the card comes back, revised or as it was,
   * with its buttons, and the panel shows it again below the agent's answer.
   */
  private async reviseCard(ts: string, words: string, from: Actor, via: AskVia, post: (answer: string) => Promise<unknown>): Promise<void> {
    const ask = this.askable.get(ts);
    const entry = [...this.cards.entries()].find(([, c]) => c.ts === ts);
    if (!ask || !entry) return;
    const [id, card] = entry;
    const event = () => ({ id, what: card.what, thread: card.thread, choices: choicesOf(card.blocks) });
    this.revising.set(id, (this.revising.get(id) ?? 0) + 1);
    try {
      await this.app.client.chat
        .update({ channel: this.channel("approvals"), ts, text: card.what, blocks: [...card.blocks.filter((b) => b.type !== "actions"), { type: "context", elements: [{ type: "mrkdwn", text: await this.toUser(copy.cardRevising(label(from))) }] }] as never })
        .catch((e) => console.error(`[team] could not withdraw a card under revision: ${(e as Error).message}`));
      await Promise.resolve(this.hooks.revising?.(event())).catch((e) => console.error(`[team] card hook failed: ${(e as Error).message}`));
      const got = await ask(words, from, via);
      await post(typeof got === "string" ? got : got.text);
      if (typeof got !== "string" && got.revision) await this.revise(ts, got.revision).catch((e) => console.error(`[team] could not revise a card: ${(e as Error).message}`));
    } finally {
      const left = (this.revising.get(id) ?? 1) - 1;
      if (left > 0) this.revising.set(id, left);
      else this.revising.delete(id);
      // The card comes back with its buttons, unless it went meanwhile (expired, or another revision still runs).
      if (!left && this.cards.has(id) && this.waits.has(id)) {
        await this.app.client.chat
          .update({ channel: this.channel("approvals"), ts, text: card.what, blocks: card.blocks as never })
          .catch((e) => console.error(`[team] could not restore a revised card: ${(e as Error).message}`));
        await Promise.resolve(this.hooks.revised?.(event())).catch((e) => console.error(`[team] card hook failed: ${(e as Error).message}`));
      }
    }
  }

  /**
   * An approver agreed in the conversation ("save it"): the waiting diff card is decided as if they
   * pressed Approve. The caller has checked they approve. The first decision, anywhere, wins.
   */
  async approveFromThread(thread: ReplyTarget, user: string): Promise<"ok" | "gone" | "revising"> {
    const card = this.diffIn(thread);
    if (!card) return "gone";
    if (this.revising.has(card.id)) return "revising";
    return (await this.decide(card.id, "approve", user, this.channel("approvals"), card.ts, card.blocks)) ? "ok" : "gone";
  }

  async decideFromPanel(thread: string, id: string, choice: string, email: string, reason?: string): Promise<"ok" | "gone" | "not-here" | "bad-choice" | "revising"> {
    const card = this.cards.get(id);
    if (!card || !this.waits.has(id)) return "gone";
    if (this.revising.has(id)) return "revising";
    if (card.budget || !card.thread || !isWeb(card.thread) || card.thread.thread !== thread) return "not-here";
    if (!choicesOf(card.blocks).includes(choice)) return "bad-choice";
    const why = choice === "reason" ? reason?.trim().slice(0, 500) || undefined : undefined;
    const ok = await this.decide(id, choice === "reason" ? "reject" : choice, email, this.channel("approvals"), card.ts, card.blocks, why);
    return ok ? "ok" : "gone";
  }

  private async card(
    id: string,
    what: string,
    blocks: Block[],
    fallback = "reject",
    thread?: ReplyTarget,
    ops?: string,
    origin?: CardOrigin,
    held = false,
    extra: { ms?: number; budget?: { requester: Actor; limit: number; approverCount: number } } = {},
  ): Promise<{ ts?: string; decided: Promise<CardResult> }> {
    what = await this.toUser(what);
    // Whose request it is. A card from the panel has no thread here to open, so it says what they asked.
    const person = origin?.requester && origin.requester.surface !== "schedule" ? origin.requester : undefined;
    // A save card quotes the request wherever it came from: "save it" says nothing about what is saved.
    if (person) blocks.unshift(section(copy.cardOrigin(label(person), isWeb(thread), isWeb(thread) || held ? origin?.words : undefined)));
    for (const b of blocks) {
      const t = (b as { text?: { text?: string } }).text;
      if (b.type === "section" && t?.text) t.text = (await this.toUser(t.text)).slice(0, MAX_SECTION);
    }
    const ts = await this.postIn("approvals", what, blocks);
    if (ops) await this.log(`:card_index: card ${id.slice(0, 8)}: ${what}`, ops);
    this.cards.set(id, { ts, what, blocks, fallback, ...(thread ? { thread } : {}), ...(extra.budget ? { budget: extra.budget } : {}) });
    // The panel's "waiting on you" shows the card, with a link to it, until it is decided or expires.
    addWaiting({ id, kind: "approval", what, link: ts ? await this.permalink(this.channel("approvals"), ts) : undefined });
    // A panel conversation has no Slack thread to point from; surfaces.ts tells it instead.
    if (thread && ts && !isWeb(thread)) await this.pointTo(thread, ts, what);
    const event = { id, what, thread, origin, held, choices: choicesOf(blocks) };
    await Promise.resolve(this.hooks.raised?.(event)).catch((e) => console.error(`[team] card hook failed: ${(e as Error).message}`));
    const decided = this.waits.wait(id, fallback, extra.ms).then(async (d) => {
      await Promise.resolve(this.hooks.decided?.({ ...event, value: d.value, by: d.user || "expiry", reason: d.reason })).catch((e) => console.error(`[team] card hook failed: ${(e as Error).message}`));
      return d;
    });
    return { ts, decided };
  }

  private async permalink(channel: string, ts: string): Promise<string | undefined> {
    try {
      return (await this.app.client.chat.getPermalink({ channel, message_ts: ts })).permalink ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** The conversation is told a card waits on the person, with a link straight to it. */
  private async pointTo(thread: ReplyTarget, ts: string, what: string): Promise<void> {
    if (thread.channel === "approvals") return;
    let where = "in #approvals";
    try {
      const r = await this.app.client.chat.getPermalink({ channel: this.channel("approvals"), message_ts: ts });
      if (r.permalink) where = `<${r.permalink}|in #approvals>`;
    } catch {
      /* the channel name will do */
    }
    await this.reply(thread, copy.waitingOnYou(where, what)).catch((e) => console.error(`[team] card pointer failed: ${(e as Error).message}`));
  }

  /** A card whose change was revised says so above its buttons, which still decide the latest. */
  /**
   * A question revised the change: the card's own reviser rewrites the blocks that describe it, a
   * line names the question, and the note says Approve now does the revised version. Every card
   * that offers Ask registers a reviser, so no card shows one change while Approve does another.
   */
  private async revise(ts: string, rev: Revision): Promise<void> {
    const entry = [...this.cards.entries()].find(([, c]) => c.ts === ts);
    const reviser = this.revisers.get(ts);
    if (!entry || !reviser) return;
    const [id, card] = entry;
    const got = await reviser(rev);
    const why = rev.asked.words.trim() ? copy.revisedAfter(rev.asked.by, rev.asked.words) : copy.revisedBy(rev.asked.by);
    const fresh = [{ ...section(why), block_id: "revised-asked" } as Block, ...got.blocks];
    // A revision that touches other documents retitles the card and the panel's waiting line.
    if (got.what) {
      card.what = await this.toUser(got.what);
      addWaiting({ id, kind: "approval", what: card.what, link: await this.permalink(this.channel("approvals"), ts) });
    }
    for (const b of fresh) {
      const t = (b as { text?: { text?: string } }).text;
      if (b.type === "section" && t?.text) t.text = (await this.toUser(t.text)).slice(0, MAX_SECTION);
    }
    const ids = new Set(fresh.map((b) => (b as { block_id?: string }).block_id).filter(Boolean));
    const isOld = (b: Block) => ids.has((b as { block_id?: string }).block_id ?? "");
    const at = card.blocks.findIndex(isOld);
    const kept = card.blocks.filter((b) => !isOld(b));
    // The question line goes where the old description began; a first revision puts it before the buttons' explanation.
    const pos = at >= 0 ? at : Math.max(0, kept.findIndex((b) => b.type === "actions") - 1);
    card.blocks = [...kept.slice(0, pos), ...fresh, ...kept.slice(pos)];
    await this.noteOnCard(ts, copy.cardRevised(rev.agent));
    // The documents as revised, so the version an approver opens is the one Approve saves.
    for (const d of rev.documents ?? []) await this.offerDocument({ channel: "approvals", thread: ts }, d);
  }

  private async noteOnCard(ts: string, note: string): Promise<void> {
    const entry = [...this.cards.entries()].find(([, c]) => c.ts === ts);
    if (!entry) return;
    const [, card] = entry;
    const text = await this.toUser(note);
    const revisedNote = (b: Block) => b.type === "context" && String((b as { elements?: { text?: string }[] }).elements?.[0]?.text ?? "").startsWith(":pencil2:");
    const kept = card.blocks.filter((b) => !revisedNote(b));
    const at = kept.findIndex((b) => b.type === "actions");
    const block = { type: "context", elements: [{ type: "mrkdwn", text }] } as Block;
    card.blocks = at < 0 ? [...kept, block] : [...kept.slice(0, at), block, ...kept.slice(at)];
    await this.app.client.chat
      .update({ channel: this.channel("approvals"), ts, text: card.what, blocks: card.blocks as never })
      .catch((e) => console.error(`[team] could not mark a revised card: ${(e as Error).message}`));
  }

  /** Nobody decided in time: the card says so, and #team-log keeps the record. */
  private async expire(id: string): Promise<void> {
    const card = this.cards.get(id);
    this.cards.delete(id);
    dropWaiting(id);
    if (!card) return;
    const note = card.budget ? copy.budgetExpiredCard : copy.expired(this.expiryHours, card.fallback === "cancel");
    if (card.ts) {
      this.askable.delete(card.ts);
      this.revisers.delete(card.ts);
      await this.app.client.chat
        .update({
          channel: this.channel("approvals"),
          ts: card.ts,
          text: note,
          blocks: [...card.blocks.filter((b) => b.type !== "actions"), { type: "context", elements: [{ type: "mrkdwn", text: note }] }] as never,
        })
        .catch((e) => console.error(`[team] could not mark an expired card: ${(e as Error).message}`));
    }
    await this.log(`${note} ${card.what}`);
  }

  /**
   * The run's answer, in the thread under the person's message. Agents write
   * standard Markdown, which the markdown block renders; a long answer goes in
   * several messages, split on line breaks, rather than being cut short.
   */
  async reply(to: ReplyTarget, text: string): Promise<void> {
    const channel = this.channel(to.channel);
    const ops = channel === this.byName.get(this.ops);
    const body = ops ? emoji(text.trim() || "(no answer)") : await this.toUser(text.trim() || copy.nothingNew);
    for (const part of chunks(body, MAX_MARKDOWN)) {
      // No link previews: an agent's answer cites sources, and a preview card per link buries it.
      const opts = { channel, ...thread(to), text: part, unfurl_links: false, unfurl_media: false };
      try {
        await this.app.client.chat.postMessage({ ...opts, blocks: [{ type: "markdown", text: part }] as never });
      } catch {
        // A workspace or client that does not take the markdown block still gets the text.
        await this.app.client.chat.postMessage(opts);
      }
    }
  }

  /** A new post in Markdown, the first part top level and any rest in its thread. */
  async post(name: string, text: string): Promise<ReplyTarget | undefined> {
    const channel = this.channel(name);
    const [first, ...rest] = chunks(await this.toUser(text.trim() || copy.nothingNew), MAX_MARKDOWN);
    const opts = { channel, text: first, unfurl_links: false, unfurl_media: false };
    let ts: string | undefined;
    try {
      ts = (await this.app.client.chat.postMessage({ ...opts, blocks: [{ type: "markdown", text: first }] as never })).ts;
    } catch {
      ts = (await this.app.client.chat.postMessage(opts)).ts;
    }
    if (!ts) return undefined;
    const to = { channel: name, thread: ts };
    // Already gated: posted as it is, so a long post is not gated twice.
    for (const part of rest) await this.app.client.chat.postMessage({ channel, thread_ts: ts, text: part, unfurl_links: false, unfurl_media: false, blocks: [{ type: "markdown", text: part }] as never }).catch(() => this.app.client.chat.postMessage({ channel, thread_ts: ts, text: part }));
    return to;
  }

  /**
   * A file as an attachment in the thread: read as bytes from `path`, so a Word
   * file, a PDF or an image arrives intact, or sent from `content`. The name and
   * title are the document's, never a repo path.
   */
  async shareFile(to: ReplyTarget, f: SharedFile): Promise<void> {
    const channel = this.channel(to.channel);
    try {
      const body = f.path ? { file: fs.readFileSync(f.path) } : { content: f.content ?? "" };
      const comment = f.comment ? { initial_comment: await this.toUser(f.comment) } : {};
      const file = { channel_id: channel, filename: f.name, title: f.title ?? f.name, ...comment, ...body };
      await this.app.client.files.uploadV2((to.thread ? { ...file, thread_ts: to.thread } : file) as never);
    } catch (err) {
      // Most likely the app predates the files:write scope. The operator hears why; the user gets the text.
      const why = (err as { data?: { error?: string } }).data?.error ?? (err as Error).message;
      console.error(`[team] file upload failed (${why}) for ${f.name}`);
      await this.log(`:warning: A file upload failed (${why}): ${f.name}. Add the files:write scope and reinstall the app.`);
      const text = f.content ?? (f.path && /\.(md|txt|csv)$/i.test(f.path) ? fs.readFileSync(f.path, "utf8") : null);
      await this.reply(to, text !== null ? `${copy.uploadFailed(f.name)}\n\n${text}` : copy.uploadFailedBinary(f.name));
    }
  }

  /** A tap on a document card: sends the format into the card's thread and updates the card. Public for the tests. */
  async docTap(a: { action_id?: string; value?: string }, b: DocTapBody): Promise<void> {
    // The library button opens a link; Slack still sends the tap, and it needs only the ack.
    if (a.action_id === "doc_link") return;
    const channelId = b.channel?.id;
    const name = channelId ? this.nameOf(channelId) : undefined;
    const user = b.user?.id;
    const ts = b.message?.ts;
    if (!channelId || !name || !user || !ts) return;
    const [ref, kind] = (a.value ?? "").split("|");
    const found = resolveOffer(ref ?? "", kind ?? "");
    const update = (line: string, k: string) =>
      this.app.client.chat
        .update({ channel: channelId, ts, text: line, blocks: afterTap(b.message?.blocks ?? [], k, line) as never })
        .catch((e) => console.error(`[team] could not update a document card: ${(e as Error).message}`));
    if ("rejected" in found) {
      await this.app.client.chat.postEphemeral({ channel: channelId, user, text: copy.docNotKept }).catch(() => {});
      await update(copy.docNotKept, "rejected");
      return;
    }
    if ("gone" in found) {
      await this.app.client.chat.postEphemeral({ channel: channelId, user, text: copy.docGone }).catch(() => {});
      return;
    }
    const to = { channel: name, thread: b.message?.thread_ts ?? ts };
    for (const f of found.files) await this.shareFile(to, f);
    await update(copy.docSent(KIND_WORDS[kind ?? ""] ?? "The file", user), kind ?? "");
  }

  /**
   * A card in the thread offering one document: a button per format, with its
   * size, and Both when there are two. Nothing is uploaded until a tap, so a
   * person on a phone downloads only what they need.
   */
  async offerDocument(to: ReplyTarget, offer: DocOffer): Promise<void> {
    const channel = this.channel(to.channel);
    const ref = encodeRef(offer.ref);
    const v = "doc" in offer.ref ? offer.ref.v : undefined;
    const head = await this.toUser([copy.docCard(offer.title, v), offer.note?.trim(), copy.docCardHint].filter(Boolean).join("\n"));
    const elements: Block[] = offer.files.map((f) => ({
      type: "button",
      action_id: `doc_${f.kind}`,
      text: { type: "plain_text", text: `${f.label} · ${sizeLabel(f.size)}` },
      value: `${ref}|${f.kind}`,
      ...(f.kind !== "pdf" && offer.files.length === 1 ? { style: "primary" } : {}),
    }));
    const docx = offer.files.find((f) => f.kind === "docx");
    const pdf = offer.files.find((f) => f.kind === "pdf");
    if (docx && pdf) elements.push({ type: "button", action_id: "doc_both", text: { type: "plain_text", text: `Both · ${sizeLabel(docx.size + pdf.size)}` }, value: `${ref}|both` });
    if (offer.libraryUrl) elements.push({ type: "button", action_id: "doc_link", text: { type: "plain_text", text: "Open in library" }, url: offer.libraryUrl });
    const text = await this.toUser(copy.docCardFallback(offer.title));
    try {
      await this.app.client.chat.postMessage({ channel, ...thread(to), text, unfurl_links: false, blocks: [section(head), { type: "actions", block_id: `doc:${ref}`.slice(0, 255), elements }] as never });
    } catch (err) {
      // No upload instead: the point of the card is that nothing downloads unasked.
      const why = (err as { data?: { error?: string } }).data?.error ?? (err as Error).message;
      await this.log(`:warning: A document card failed (${why}): ${offer.title}.`);
      await this.reply(to, offer.libraryUrl ? `${text} <${offer.libraryUrl}|Open it in your document library>.` : copy.uploadFailedBinary(offer.title));
    }
  }

  async log(text: string, detail?: string): Promise<void> {
    try {
      const ts = await this.postIn(this.ops, emoji(text));
      if (ts && detail?.trim()) await this.reply({ channel: this.ops, thread: ts }, detail);
    } catch (e) {
      console.error(`[team] slack log failed: ${(e as Error).message}`);
    }
  }

  /**
   * A tap or a Send under a question: the person's reply in that thread. The buttons go either way,
   * so a question cannot be answered twice from one message; one a newer question replaced says so
   * instead of starting another turn.
   */
  private async answerAsk(at: { channelId: string; name: string; thread: string; user: string; message: { ts?: string; blocks?: Block[] }; actionTs?: string }, answer: string): Promise<void> {
    const open = questionOpen(at.thread, at.message.ts);
    const kept = (at.message.blocks ?? []).filter((x) => x.type !== "actions" && x.block_id !== "ask_hint");
    const line = open ? `${clip(answer.replace(/\n/g, "; "), 200)}, chosen by <@${at.user}>` : copy.askClosed;
    await this.app.client.chat
      .update({ channel: at.channelId, ts: at.message.ts!, text: open ? answer : copy.askClosed, blocks: [...kept, { type: "context", elements: [{ type: "mrkdwn", text: line }] }] as never })
      .catch(() => {});
    if (!open) return;
    answeredIn(at.thread);
    const ts = at.actionTs ?? String(Date.now() / 1000);
    const reply = await this.onMessage({ channelName: at.name, text: answer, user: at.user, ts, threadTs: at.thread, from: await this.person(at.user) });
    if (reply) await this.reply({ channel: at.name, thread: at.thread }, reply);
  }

  async ask(to: ReplyTarget, raw: AskSpec): Promise<void> {
    const channel = this.channel(to.channel);
    // Every word the person reads passes the reader gate first: questions, headers, labels, descriptions.
    const spec = await gateSpec(raw, (t) => this.toUser(t), { label: 1900, header: 100 });
    if (!spec.questions.length) return;
    const text = spec.questions.map((q) => q.question).join("\n\n");
    const posted = await this.app.client.chat.postMessage({ channel, thread_ts: to.thread, text: clip(text, 3900), blocks: askBlocks(spec) as never, unfurl_links: false });
    if (to.thread) {
      const link = posted.ts ? await this.permalink(channel, posted.ts) : undefined;
      const what = askSummary(spec);
      addWaiting({ id: `q:${to.thread}`, kind: "question", what: what.length > 400 ? `${what.slice(0, 397)}...` : what, thread: to.thread, link, ts: posted.ts });
    }
  }

  async announce(text: string): Promise<void> {
    await this.postIn("hq", await this.toUser(text)).catch((e) => console.error(`[team] slack hq failed: ${(e as Error).message}`));
  }

  async approveAction(req: ActionRequest): Promise<Verdict> {
    const id = randomUUID();
    // The exact command goes to the operator channel under this card's id, and Approve runs exactly it.
    const { decided } = await this.card(id, copy.actionTitle(req.agent, req.title), [
      section(copy.actionBody(req.agent, req.title)),
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
      ]),
    ], "reject", req.thread, `run ${req.runId}, ${req.agent}, the exact command Approve runs:\n\`\`\`${req.detail.slice(0, 3500)}\`\`\``, req.origin);
    const { value } = await decided;
    return value === "approve" ? "approve" : "reject";
  }

  /**
   * A save someone who may not approve asked for. The card names the person, the documents and the
   * requests that made the change, and shows the changed lines; the full change, the documents and
   * any questions go in its thread.
   */
  async approveSave(req: SaveRequest): Promise<Decision> {
    const id = randomUUID();
    const who = req.origin?.requester ? label(req.origin.requester) : "Someone";
    const docs = [...new Set(req.files.map((f) => docName(f)).filter((d): d is string => !!d && d !== "a working file"))].slice(0, 6);
    const askable = !!req.ask;
    // What changes and its lines: built from the request, and again from a question's revision.
    const describe = (summary: string, diff: string): Block[] => {
      const { shown, more } = changedLines(diff, 12);
      return [
        { ...section(copy.saveCardWhat(summary.slice(0, 1200))), block_id: "change-what" } as Block,
        ...(shown ? [{ ...section(`\`\`\`${shown}\`\`\`${more ? `\n${copy.saveCardMore(more)}` : ""}`), block_id: "change-lines" } as Block] : []),
      ];
    };
    const more = changedLines(req.diff ?? "", 12).more;
    const { ts, decided } = await this.card(id, copy.saveCardTitle(who, docs), [
      ...((req.asks?.length ?? 0) > 1 ? [section(copy.saveCardAsks(req.asks!.slice(1)))] : []),
      ...describe(req.summary, req.diff ?? ""),
      section(copy.saveCardButtons(who)),
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
        { label: copy.reasonButton, value: "reason" },
        ...(askable ? [{ label: "Ask", value: "ask" }] : []),
      ]),
    ], "reject", req.thread, `run ${req.runId}, ${req.agent}, a conversation's save. Files:\n${req.files.map((f) => `• ${f}`).join("\n").slice(0, 3500)}`, req.origin, true);
    if (ts) {
      const to = { channel: "approvals", thread: ts };
      if (req.ask) this.askable.set(ts, req.ask);
      this.revisers.set(ts, async (r) => {
        const lines = changedLines(r.diff ?? "", 12);
        if (lines.more) await this.reply(to, `${copy.saveDiffHeading}\n\`\`\`${changedLines(r.diff ?? "", 400).shown}\`\`\``);
        const now = [...new Set((r.files ?? req.files).map((f) => docName(f)).filter((d): d is string => !!d && d !== "a working file"))].slice(0, 6);
        // A block a revision drops is still named, so the old one is removed rather than kept.
        return {
          blocks: [...describe(r.summary, r.diff ?? ""), ...(lines.shown ? [] : [{ ...section(copy.saveNoLines), block_id: "change-lines" } as Block])],
          what: copy.saveCardTitle(who, now),
        };
      });
      req.onRevise?.((r) => this.revise(ts, r));
      if (more && req.diff) await this.reply(to, `${copy.saveDiffHeading}\n\`\`\`${changedLines(req.diff, 400).shown}\`\`\``);
      for (const d of req.documents ?? []) await this.offerDocument(to, d);
    }
    const d = await decided;
    return { verdict: d.value === "approve" ? "approve" : "reject", by: d.user || "expiry", reason: d.reason };
  }

  /**
   * The card says what is being decided and what each button does, in a few
   * lines. The ops review in full, the agent's summary and the changed files
   * themselves go in the card's thread, where any reply is a question answered
   * from the diff while the card stays open.
   */
  async approveDiff(req: DiffRequest): Promise<Decision> {
    const id = randomUUID();
    const { rest } = splitReview(req.review);
    const task = req.task;
    // The check's verdict and what changes: built from the run, and again from a question's revision.
    const describe = (review: string, committed: string[]): Block[] => {
      const s = splitReview(review);
      const docs = [...new Set(committed.map((f) => docName(f) ?? "a working file"))];
      const named = docs.filter((d) => d !== "a working file").slice(0, 8);
      const others = docs.length - named.length;
      const changes = [...named, ...(others || !named.length ? ["supporting working files"] : [])];
      return [
        { ...section(copy.diffVerdict(s.verdict, s.deciding) || `*Our check:* ${review.slice(0, 600)}`), block_id: "change-verdict" } as Block,
        { ...section(`${copy.diffDocs(changes)}\n${diffLanding(committed, this.mode)}`), block_id: "change-docs" } as Block,
      ];
    };
    const { ts, decided } = await this.card(id, copy.diffTitle(req.agent, clip(task, 100)), [
      section(copy.diffAsked(req.agent, task.slice(0, 400))),
      ...describe(req.review, req.committed),
      section(copy.diffThread),
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
        { label: copy.reasonButton, value: "reason" },
        { label: "Ask", value: "ask" },
      ]),
    ], "reject", req.thread, [
      `run ${req.runId} · $${req.costUsd.toFixed(2)} · ${req.credential} · lands on ${req.landsOn}`,
      `files: ${req.committed.join(", ")}`,
      req.dropped.length ? `not landing (outside what ${req.agent} owns): ${req.dropped.join(", ")}` : "",
      "```" + req.stat.slice(0, 2500) + "```",
    ].filter(Boolean).join("\n"), req.origin);
    if (ts) {
      this.askable.set(ts, req.ask);
      this.diffs.add(id);
      this.revisers.set(ts, async (r) => ({ blocks: describe(r.review ?? req.review, r.files ?? req.committed) }));
      const to = { channel: "approvals", thread: ts };
      await this.reply(to, `${copy.diffCheckHeading}\n${rest || req.review}`);
      await this.reply(to, `${copy.diffSummaryHeading}\n${req.summary}`);
      for (const d of req.documents ?? []) await this.offerDocument(to, d);
    }
    const { value, user, reason } = await decided.finally(() => this.diffs.delete(id));
    return { verdict: value === "approve" ? "approve" : "reject", by: user || "expiry", reason };
  }

  async chooseFallback(req: FallbackRequest): Promise<FallbackChoice> {
    const id = randomUUID();
    const when = req.resetsAt ? `<!date^${Math.floor(req.resetsAt)}^{date_short_pretty} {time}|${new Date(req.resetsAt * 1000).toISOString()}>` : "an unknown time";
    const { decided } = await this.card(id, copy.fallbackTitle(req.agent), [
      section(copy.fallbackBody(req.agent, req.task.slice(0, 200), when, req.perRunCapUsd)),
      buttons(id, [
        { label: "Wait for the reset", value: "wait", style: "primary" },
        { label: "Continue at extra cost", value: "api" },
        { label: "Cancel this", value: "cancel", style: "danger" },
      ]),
    ], "cancel", req.thread, `run ${req.runId}: subscription limit; API cap $${req.perRunCapUsd.toFixed(2)} per run`, req.origin);
    const { value } = await decided;
    return value as FallbackChoice;
  }

  /**
   * A person over today's budget asks for more (agent-team.md, "Budgets"). Every approver may decide
   * except the person asking, unless they are the only approver. The card ends at the reset.
   */
  async approveBudget(req: BudgetRequest): Promise<BudgetChoice> {
    const id = req.id;
    const who = label(req.requester);
    const { decided } = await this.card(
      id,
      copy.budgetCardTitle(who),
      [
        section(copy.cardOrigin(who, req.onPanel, req.words)),
        section(copy.budgetCardBody(req.agent, req.spent, req.limit)),
        buttons(id, [
          { label: copy.budgetButtons.grant5, value: "grant5", style: "primary" },
          { label: copy.budgetButtons.grant10, value: "grant10" },
          { label: copy.budgetButtons.double, value: "double" },
          { label: copy.budgetButtons.custom, value: "custom" },
          { label: copy.budgetButtons.refuse, value: "refuse", style: "danger" },
          { label: copy.budgetButtons.reason, value: "reason" },
        ]),
      ],
      "expired",
      undefined,
      `budget request ${id}: ${who}, ${req.spent.toFixed(2)} of ${req.limit.toFixed(2)} USD`,
      undefined,
      false,
      { ms: req.expiresAt - Date.now() + 5 * 60_000, budget: { requester: req.requester, limit: req.limit, approverCount: req.approverCount } },
    );
    const { value, user, reason } = await decided;
    // The Slack member id: the dispatcher names them by email, as every decision is recorded.
    const by = user;
    const amount = grantOf(value, req.limit);
    if (amount !== null && user) return { choice: "grant", amount, by };
    if ((value === "refuse" || value === "reject") && user) return { choice: "refuse", by, ...(reason ? { reason } : {}) };
    return { choice: "closed" };
  }

  /** Ends a budget card nobody decided: its wait settles as closed and the card carries the note. */
  closeBudget(id: string, note: string): Promise<void> {
    return this.close(id, "expired", note);
  }

  /**
   * Withdraws a card whose conversation was deleted: its wait settles on the card's own fallback, as an
   * expiry does, so a parked save never runs against changes that are gone, and the card says why.
   */
  withdraw(id: string, note: string): Promise<void> {
    const card = this.cards.get(id);
    return card ? this.close(id, card.fallback, note) : Promise.resolve();
  }

  private async close(id: string, value: string, note: string): Promise<void> {
    const card = this.cards.get(id);
    if (!this.waits.settle(id, value, "")) return;
    this.cards.delete(id);
    dropWaiting(id);
    if (!card?.ts) return;
    await this.app.client.chat
      .update({
        channel: this.channel("approvals"),
        ts: card.ts,
        text: note,
        blocks: [...card.blocks.filter((b) => b.type !== "actions"), { type: "context", elements: [{ type: "mrkdwn", text: note }] }] as never,
      })
      .catch((e) => console.error(`[team] could not close a card: ${(e as Error).message}`));
  }
}
