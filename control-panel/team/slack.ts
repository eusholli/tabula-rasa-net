import { randomUUID } from "node:crypto";
import bolt from "@slack/bolt";
import type { ActionRequest, Approver, DiffRequest, FallbackChoice, FallbackRequest, ReplyTarget, Verdict } from "./approver.ts";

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
}

const MAX_SECTION = 2900;
/** Slack takes 12,000 characters of markdown blocks per message. */
const MAX_MARKDOWN = 11_000;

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

export class SlackApprover implements Approver {
  private app: InstanceType<typeof App>;
  private pending = new Map<string, (value: string, user: string) => void>();
  /** Card ts -> question handler, for "Ask" threads. */
  private askable = new Map<string, (q: string) => Promise<string>>();
  private byName = new Map<string, string>();
  private byId = new Map<string, string>();

  constructor(
    tokens: { bot: string; app: string },
    channels: Record<string, string>,
    private approvers: string[],
    private onMessage: (m: InboundMessage) => Promise<string | null>,
  ) {
    for (const [name, id] of Object.entries(channels)) {
      this.byName.set(name, id);
      this.byId.set(id, name);
    }
    this.app = new App({ token: tokens.bot, appToken: tokens.app, socketMode: true, logLevel: LogLevel.WARN });

    this.app.action(/^team_/, async ({ ack, body, action }) => {
      await ack();
      const value = (action as { value?: string }).value ?? "";
      const [id, choice] = value.split("|");
      const user = (body as { user?: { id?: string } }).user?.id ?? "someone";
      const resolve = this.pending.get(id);
      const msg = (body as { message?: { ts?: string; blocks?: Block[] }; channel?: { id?: string } });
      if (choice !== "ask" && this.approvers.length > 0 && !this.approvers.includes(user)) {
        if (msg.channel?.id) {
          await this.app.client.chat.postEphemeral({ channel: msg.channel.id, user, text: "Only the approvers named in roster.yaml can decide this card." });
        }
        return;
      }
      if (choice !== "ask" && !resolve && msg.channel?.id && msg.message?.ts) {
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
      if (!resolve) return;
      this.pending.delete(id);
      resolve(choice, user);
      if (msg.channel?.id && msg.message?.ts) {
        const kept = (msg.message.blocks ?? []).filter((b) => b.type !== "actions");
        const labels: Record<string, string> = {
          approve: ":white_check_mark: Approved",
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
        const answer = await this.askable.get(m.thread_ts)!(m.text);
        await say({ text: answer.slice(0, 3900), thread_ts: m.thread_ts });
        return;
      }
      const name = this.byId.get(m.channel);
      if (!name || name === "approvals" || name === "team-log") return;
      const reply = await this.onMessage({ channelName: name, text: m.text, user: m.user, ts: m.ts });
      if (reply) await say({ text: reply, thread_ts: m.ts });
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

  private async post(name: string, text: string, blocks?: Block[]): Promise<string | undefined> {
    const r = await this.app.client.chat.postMessage({ channel: this.channel(name), text, ...(blocks ? { blocks } : {}) });
    return r.ts;
  }

  private wait(id: string): Promise<{ value: string; user: string }> {
    return new Promise((resolve) => this.pending.set(id, (value, user) => resolve({ value, user })));
  }

  /**
   * The run's answer, in the thread under the person's message. Agents write
   * standard Markdown, which the markdown block renders; a long answer goes in
   * several messages, split on line breaks, rather than being cut short.
   */
  async reply(to: ReplyTarget, text: string): Promise<void> {
    const channel = this.channel(to.channel);
    for (const part of chunks(text.trim() || "(no answer)", MAX_MARKDOWN)) {
      try {
        await this.app.client.chat.postMessage({ channel, thread_ts: to.thread, text: part, blocks: [{ type: "markdown", text: part }] as never });
      } catch {
        // A workspace or client that does not take the markdown block still gets the text.
        await this.app.client.chat.postMessage({ channel, thread_ts: to.thread, text: part });
      }
    }
  }

  /** A worktree file as an attachment in the thread, so it can be read and downloaded as it is. */
  async shareFile(to: ReplyTarget, relPath: string, content: string): Promise<void> {
    const channel = this.channel(to.channel);
    try {
      await this.app.client.files.uploadV2({
        channel_id: channel,
        thread_ts: to.thread,
        filename: relPath.split("/").at(-1) ?? "file.txt",
        title: relPath,
        content,
      });
    } catch (err) {
      // Most likely the app predates the files:write scope: post the text instead.
      const why = (err as { data?: { error?: string } }).data?.error ?? (err as Error).message;
      console.error(`[team] file upload failed (${why}); posting ${relPath} as text`);
      await this.reply(to, `\`${relPath}\` _(posted as text: the upload failed with ${why}; add the files:write scope and reinstall the app)_\n\n${content}`);
    }
  }

  async log(text: string): Promise<void> {
    await this.post("team-log", text).catch((e) => console.error(`[team] slack log failed: ${(e as Error).message}`));
  }

  async announce(text: string): Promise<void> {
    await this.post("hq", text).catch((e) => console.error(`[team] slack hq failed: ${(e as Error).message}`));
  }

  async approveAction(req: ActionRequest): Promise<Verdict> {
    const id = randomUUID();
    await this.post("approvals", `${req.agent}: ${req.title}`, [
      section(`*${req.title}*\n_${req.agent}_, run \`${req.runId}\`. The run is paused until you decide.`),
      section("```" + req.detail.slice(0, 2700) + "```"),
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
      ]),
    ]);
    const { value } = await this.wait(id);
    return value === "approve" ? "approve" : "reject";
  }

  async approveDiff(req: DiffRequest): Promise<Verdict> {
    const id = randomUUID();
    const files = req.committed.map((f) => `\`${f}\``).join("\n");
    const dropped = req.dropped.length ? `\n_Not landing (outside what ${req.agent} owns): ${req.dropped.slice(0, 8).join(", ")}_` : "";
    const ts = await this.post("approvals", `${req.agent} wants to land: ${req.task.slice(0, 80)}`, [
      section(`*${req.agent}* finished: ${req.task}`),
      section(`*What ops found*\n${req.review}`),
      section(`*The agent's summary*\n${req.summary}`),
      section(`*Files*\n${files}${dropped}\n\`\`\`${req.stat.slice(0, 1200)}\`\`\``),
      { type: "context", elements: [{ type: "mrkdwn", text: `run \`${req.runId}\` · $${req.costUsd.toFixed(2)} · ${req.credential}` }] },
      buttons(id, [
        { label: "Approve", value: "approve", style: "primary" },
        { label: "Reject", value: "reject", style: "danger" },
        { label: "Ask", value: "ask" },
      ]),
    ]);
    if (ts) this.askable.set(ts, req.ask);
    const { value } = await this.wait(id);
    return value === "approve" ? "approve" : "reject";
  }

  async chooseFallback(req: FallbackRequest): Promise<FallbackChoice> {
    const id = randomUUID();
    const when = req.resetsAt ? `<!date^${Math.floor(req.resetsAt)}^{date_short_pretty} {time}|${new Date(req.resetsAt * 1000).toISOString()}>` : "an unknown time";
    await this.post("approvals", "Subscription usage limit reached", [
      section(
        `*The subscription's usage limit is reached.* The queue is paused.\n_${req.agent}_ was on: ${req.task.slice(0, 200)}\nThe limit resets at ${when}.\nOn the API key this run is capped at $${req.perRunCapUsd.toFixed(2)}; $${req.dailyLeftUsd.toFixed(2)} of today's cap is left.`,
      ),
      buttons(id, [
        { label: "Wait for the reset", value: "wait", style: "primary" },
        { label: "Continue on API key", value: "api" },
        { label: "Cancel this run", value: "cancel", style: "danger" },
      ]),
    ]);
    const { value } = await this.wait(id);
    return value as FallbackChoice;
  }
}
