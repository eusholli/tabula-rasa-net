import { randomUUID } from "node:crypto";
import bolt from "@slack/bolt";
import type { ActionRequest, Approver, DiffRequest, FallbackChoice, FallbackRequest, ReplyTarget, RequestCard, RequestChoice, Verdict } from "./approver.ts";

const { App, LogLevel } = bolt;

/**
 * The Slack gateway, in Socket Mode: the runtime opens an outbound websocket to
 * Slack, so nothing listens on a public port and the same code runs on the
 * MacBook and on the VPS behind its firewall.
 *
 * Cards are Block Kit messages in #approvals. A button click resolves the
 * promise a run is parked on, then the card is rewritten to say who decided, so
 * the channel reads as a record rather than a list of open buttons.
 */

type Block = Record<string, unknown>;

export interface InboundMessage {
  channelName: string;
  text: string;
  user: string;
  ts: string;
  /** Set when the message is a reply in a thread: the thread's first message. */
  threadTs?: string;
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

function section(text: string): Block {
  return { type: "section", text: { type: "mrkdwn", text: text.length > MAX_SECTION ? `${text.slice(0, MAX_SECTION)}…` : text } };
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

/**
 * The cards a run is parked on. Each wait ends on a click or, when nobody
 * decides within the expiry, on its fallback value (Reject, or Cancel for the
 * usage-limit card), so a forgotten card never holds a run and its locks forever.
 */
export class CardWaits {
  private open = new Map<string, { settle: (value: string, user: string) => void; timer: NodeJS.Timeout }>();

  constructor(
    private expiryMs: number,
    private onExpire: (id: string) => void,
  ) {}

  wait(id: string, fallback: string): Promise<{ value: string; user: string }> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.settle(id, fallback, "")) return;
        this.onExpire(id);
      }, this.expiryMs);
      this.open.set(id, { settle: (value, user) => resolve({ value, user }), timer });
    });
  }

  has(id: string): boolean {
    return this.open.has(id);
  }

  /** Ends a wait. False when it already ended, by a click or by expiry. */
  settle(id: string, value: string, user: string): boolean {
    const w = this.open.get(id);
    if (!w) return false;
    this.open.delete(id);
    clearTimeout(w.timer);
    w.settle(value, user);
    return true;
  }
}

export class SlackApprover implements Approver {
  private app: InstanceType<typeof App>;
  private waits: CardWaits;
  /** Card id -> where the card is and what it was for, so an expired card can be rewritten and logged. */
  private cards = new Map<string, { ts?: string; what: string; blocks: Block[]; fallback: string }>();
  /** Card ts -> question handler, for "Ask" threads. */
  private askable = new Map<string, (q: string) => Promise<string>>();
  private byName = new Map<string, string>();
  private byId = new Map<string, string>();

  constructor(
    tokens: { bot: string; app: string },
    channels: Record<string, string>,
    private approvers: string[],
    private onMessage: (m: InboundMessage) => Promise<string | null>,
    private expiryHours = 72,
  ) {
    for (const [name, id] of Object.entries(channels)) {
      this.byName.set(name, id);
      this.byId.set(id, name);
    }
    this.waits = new CardWaits(expiryHours * 3_600_000, (id) => void this.expire(id));
    this.app = new App({ token: tokens.bot, appToken: tokens.app, socketMode: true, logLevel: LogLevel.WARN });

    this.app.action(/^team_/, async ({ ack, body, action }) => {
      await ack();
      const value = (action as { value?: string }).value ?? "";
      const [id, choice] = value.split("|");
      const user = (body as { user?: { id?: string } }).user?.id ?? "someone";
      const open = this.waits.has(id);
      const msg = (body as { message?: { ts?: string; blocks?: Block[] }; channel?: { id?: string } });
      if (choice !== "ask" && this.approvers.length > 0 && !this.approvers.includes(user)) {
        if (msg.channel?.id) {
          await this.app.client.chat.postEphemeral({ channel: msg.channel.id, user, text: "Only the approvers named in roster.yaml can decide this card." });
        }
        return;
      }
      if (choice !== "ask" && !open && msg.channel?.id && msg.message?.ts) {
        // A card from before a restart: the run it belonged to is gone.
        await this.app.client.chat.update({
          channel: msg.channel.id,
          ts: msg.message.ts,
          text: "This run ended when the runtime restarted. Ask again for the work if it is still wanted.",
          blocks: [
            ...(msg.message.blocks ?? []).filter((b) => b.type !== "actions"),
            { type: "context", elements: [{ type: "mrkdwn", text: "Expired: the runtime restarted while this card was open." }] },
          ] as never,
        });
        return;
      }
      if (choice === "ask") {
        if (msg.channel?.id && msg.message?.ts) {
          await this.app.client.chat.postMessage({
            channel: msg.channel.id,
            thread_ts: msg.message.ts,
            text: "Reply in this thread with your question. The card stays open.",
          });
        }
        return;
      }
      if (!this.waits.settle(id, choice, user)) return;
      this.cards.delete(id);
      if (msg.channel?.id && msg.message?.ts) {
        const kept = (msg.message.blocks ?? []).filter((b) => b.type !== "actions");
        const labels: Record<string, string> = {
          approve: ":white_check_mark: Approved",
          trust: ":white_check_mark: Approved and route trusted",
          reject: ":x: Rejected",
          wait: ":hourglass: Waiting for the reset",
          api: ":credit_card: Continuing on the API key",
          cancel: ":x: Cancelled",
        };
        await this.app.client.chat.update({
          channel: msg.channel.id,
          ts: msg.message.ts,
          text: labels[choice] ?? choice,
          blocks: [...kept, { type: "context", elements: [{ type: "mrkdwn", text: `${labels[choice] ?? choice} by <@${user}>` }] }] as never,
        });
        this.askable.delete(msg.message.ts);
      }
    });

    this.app.message(async ({ message, say }) => {
      const m = message as { channel: string; text?: string; user?: string; ts: string; thread_ts?: string; bot_id?: string; subtype?: string };
      if (m.bot_id || m.subtype || !m.text || !m.user) return;
      if (m.thread_ts && this.askable.has(m.thread_ts)) {
        const answer = await this.askable.get(m.thread_ts)!(slackText(m.text));
        await say({ text: answer.slice(0, 3900), thread_ts: m.thread_ts });
        return;
      }
      const name = this.byId.get(m.channel);
      if (!name || name === "approvals" || name === "team-log") return;
      const reply = await this.onMessage({ channelName: name, text: slackText(m.text), user: m.user, ts: m.ts, threadTs: m.thread_ts });
      if (reply) await say({ text: reply, thread_ts: m.thread_ts ?? m.ts });
    });
  }

  async start(): Promise<void> {
    await this.app.start();
  }

  async stop(): Promise<void> {
    await this.app.stop();
  }

  private channel(name: string): string {
    const id = this.byName.get(name);
    if (!id) throw new Error(`roster.yaml has no Slack channel id for #${name}`);
    return id;
  }

  private async postIn(name: string, text: string, blocks?: Block[]): Promise<string | undefined> {
    const r = await this.app.client.chat.postMessage({ channel: this.channel(name), text, ...(blocks ? { blocks } : {}) });
    return r.ts;
  }

  /** Posts a card to #approvals and parks on it until a click or the expiry. */
  private async card(id: string, what: string, blocks: Block[], fallback = "reject", thread?: ReplyTarget): Promise<{ ts?: string; decided: Promise<{ value: string; user: string }> }> {
    const ts = await this.postIn("approvals", what, blocks);
    this.cards.set(id, { ts, what, blocks, fallback });
    if (thread && ts) await this.pointTo(thread, ts, what);
    return { ts, decided: this.waits.wait(id, fallback) };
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
    await this.reply(thread, `:raised_hand: Waiting on your decision ${where}: ${what}`).catch((e) => console.error(`[team] card pointer failed: ${(e as Error).message}`));
  }

  /** Nobody decided in time: the card says so, and #team-log keeps the record. */
  private async expire(id: string): Promise<void> {
    const card = this.cards.get(id);
    this.cards.delete(id);
    if (!card) return;
    const note = `:hourglass: ${card.fallback === "cancel" ? "Cancelled" : "Rejected"}: no decision within ${this.expiryHours} hours.`;
    if (card.ts) {
      this.askable.delete(card.ts);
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
    for (const part of chunks(emoji(text.trim() || "(no answer)"), MAX_MARKDOWN)) {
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
    const [first, ...rest] = chunks(emoji(text.trim() || "(no answer)"), MAX_MARKDOWN);
    const opts = { channel, text: first, unfurl_links: false, unfurl_media: false };
    let ts: string | undefined;
    try {
      ts = (await this.app.client.chat.postMessage({ ...opts, blocks: [{ type: "markdown", text: first }] as never })).ts;
    } catch {
      ts = (await this.app.client.chat.postMessage(opts)).ts;
    }
    if (!ts) return undefined;
    const to = { channel: name, thread: ts };
    if (rest.length) await this.reply(to, rest.join("\n"));
    return to;
  }

  /** A worktree file as an attachment in the thread, so it can be read and downloaded as it is. */
  async shareFile(to: ReplyTarget, relPath: string, content: string): Promise<void> {
    const channel = this.channel(to.channel);
    try {
      const file = { channel_id: channel, filename: relPath.split("/").at(-1) ?? "file.txt", title: relPath, content };
      await this.app.client.files.uploadV2(to.thread ? { ...file, thread_ts: to.thread } : file);
    } catch (err) {
      // Most likely the app predates the files:write scope: post the text instead.
      const why = (err as { data?: { error?: string } }).data?.error ?? (err as Error).message;
      console.error(`[team] file upload failed (${why}); posting ${relPath} as text`);
      await this.reply(to, `\`${relPath}\` _(posted as text: the upload failed with ${why}; add the files:write scope and reinstall the app)_\n\n${content}`);
    }
  }

  async log(text: string, detail?: string): Promise<void> {
    try {
      const ts = await this.postIn("team-log", text);
      if (ts && detail?.trim()) await this.reply({ channel: "team-log", thread: ts }, detail);
    } catch (e) {
      console.error(`[team] slack log failed: ${(e as Error).message}`);
    }
  }

  async announce(text: string): Promise<void> {
    await this.postIn("hq", text).catch((e) => console.error(`[team] slack hq failed: ${(e as Error).message}`));
  }

  async approveAction(req: ActionRequest): Promise<Verdict> {
    const id = randomUUID();
    const { decided } = await this.card(id, `${req.agent}: ${req.title}`, [
      section(`*${req.title}*\n_${req.agent}_, run \`${req.runId}\`. The run is paused until you decide.`),
      section("```" + req.detail.slice(0, 2700) + "```"),
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
      ]),
    ], "reject", req.thread);
    const { value } = await decided;
    return value === "approve" ? "approve" : "reject";
  }

  /**
   * The card says what is being decided and what each button does, in a few
   * lines. The ops review in full, the agent's summary and the changed files
   * themselves go in the card's thread, where any reply is a question answered
   * from the diff while the card stays open.
   */
  async approveDiff(req: DiffRequest): Promise<Verdict> {
    const id = randomUUID();
    const { verdict, deciding, rest } = splitReview(req.review);
    const n = req.committed.length;
    const asked = req.requestedBy
      ? `*${req.requestedBy.from}* asked *${req.agent}* for this: ${req.requestedBy.task.slice(0, 400)}`
      : `*${req.agent}* was asked: ${req.task.slice(0, 400)}`;
    const dropped = req.dropped.length ? `\n_Not landing (outside what ${req.agent} owns): ${req.dropped.slice(0, 8).join(", ")}_` : "";
    const { ts, decided } = await this.card(id, `${req.agent} wants to land ${n} file(s): ${clip(req.requestedBy?.task ?? req.task, 100)}`, [
      section(asked),
      section([verdict && `*Ops verdict:* ${verdict}`, deciding && `*You are deciding:* ${deciding}`].filter(Boolean).join("\n") || `*Ops review:* ${req.review.slice(0, 600)}`),
      section(
        `*Approve* commits ${n} file(s) to \`${req.landsOn}\`. Nothing is published, posted or sent, and nothing reaches main until you merge that branch. *Reject* discards them.\n` +
          `${req.committed.slice(0, 8).map((f) => `\`${f}\``).join("\n")}${n > 8 ? `\n…and ${n - 8} more` : ""}${dropped}`,
      ),
      section(":thread: *Open the thread* for the full review, the agent's summary and the files to read. Reply there with any question and an agent answers from the diff; the card stays open."),
      { type: "context", elements: [{ type: "mrkdwn", text: `run \`${req.runId}\` · $${req.costUsd.toFixed(2)} · ${req.credential}${req.requestedBy ? ` · request \`${req.requestedBy.id}\` · chain \`${req.requestedBy.chain}\`` : ""}` }] },
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
        { label: "Ask", value: "ask" },
      ]),
    ], "reject", req.thread);
    if (ts) {
      this.askable.set(ts, req.ask);
      const to = { channel: "approvals", thread: ts };
      await this.reply(to, `*What ops found*\n${rest || req.review}`);
      await this.reply(to, `*The agent's summary*\n${req.summary}\n\n\`\`\`${req.stat.slice(0, 1200)}\`\`\``);
      for (const f of req.files ?? []) await this.shareFile(to, f.path, f.content);
      const attached = new Set((req.files ?? []).map((f) => f.path));
      const missing = req.committed.filter((f) => !attached.has(f));
      if (missing.length) {
        await this.reply(to, `Not attached (not text, over 150 KB, or past the first six): ${missing.slice(0, 12).map((f) => `\`${f}\``).join(", ")}${missing.length > 12 ? ` and ${missing.length - 12} more` : ""}. Ask here and an agent will describe them, or read them on the run's branch.`);
      }
      await this.reply(to, "Ask anything about this change by replying here, for example \"what would a reader object to?\" or \"show me the claim with the weakest source\". The card waits.");
    }
    const { value } = await decided;
    return value === "approve" ? "approve" : "reject";
  }

  async chooseFallback(req: FallbackRequest): Promise<FallbackChoice> {
    const id = randomUUID();
    const when = req.resetsAt ? `<!date^${Math.floor(req.resetsAt)}^{date_short_pretty} {time}|${new Date(req.resetsAt * 1000).toISOString()}>` : "an unknown time";
    const { decided } = await this.card(id, `${req.agent}: subscription usage limit reached`, [
      section(
        `*The subscription's usage limit is reached.* The queue is paused.\n_${req.agent}_ was on: ${req.task.slice(0, 200)}\nThe limit resets at ${when}.\nOn the API key this run is capped at $${req.perRunCapUsd.toFixed(2)}; $${req.dailyLeftUsd.toFixed(2)} of today's cap is left.`,
      ),
      buttons(id, [
        { label: "Wait for the reset", value: "wait", style: "primary" },
        { label: "Continue on API key", value: "api" },
        { label: "Cancel this run", value: "cancel", style: "danger" },
      ]),
    ], "cancel", req.thread);
    const { value } = await decided;
    return value as FallbackChoice;
  }

  async approveRequest(req: RequestCard): Promise<RequestChoice> {
    const id = randomUUID();
    const { decided } = await this.card(id, `${req.from} asks ${req.to}: ${clip(req.task, 100)}`, [
      section(`*${req.from}* asks *${req.to}* to run${req.skill ? ` \`${req.skill}\`` : ""} (Class ${req.class})\n${req.task.slice(0, 1500)}`),
      section(`*Prompted by* \`${req.source}\``),
      section(
        `*Approve* starts one run of *${req.to}*${req.skill ? ` with \`${req.skill}\`` : ""}, on the subscription and under the usual caps. ` +
          (req.class === "C"
            ? "Its changes come back to you as their own card before anything lands."
            : `As Class ${req.class} its changes land on the approved branch without a further card; nothing is published or sent.`) +
          " *Reject* drops the request.",
      ),
      {
        type: "context",
        elements: [{
          type: "mrkdwn",
          text: `route \`${req.route}\` · request \`${req.id}\` · chain \`${req.chain}\` hop ${req.hop} · Trusting the route starts future requests on it without a card; Class C work still raises its own. Undo with \`untrust ${req.route}\` in #hq.`,
        }],
      },
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Approve and trust route", value: "trust" },
        { label: "Reject", value: "reject", style: "danger" },
      ]),
    ], "reject", req.thread);
    const { value, user } = await decided;
    return { choice: value === "approve" || value === "trust" ? value : "reject", by: user || "expiry" };
  }
}
