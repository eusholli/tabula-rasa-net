import { isWeb, type ActionRequest, type Approver, type BudgetChoice, type BudgetRequest, type Decision, type DiffRequest, type DocOffer, type FallbackChoice, type FallbackRequest, type ReplyTarget, type SaveRequest, type SharedFile, type Verdict } from "./approver.ts";
import type { AskSpec } from "./ask.ts";
import { audit } from "./audit.ts";
import { deciderLabel } from "./runner.ts";
import type { CardEvent, SlackApprover } from "./slack.ts";
import type { WebSurface } from "./web.ts";

/**
 * The one Approver the team is given in production. What is said in a conversation goes where the
 * conversation is: a panel thread to the panel (web.ts), a Slack thread to Slack. Everything else
 * is Slack's: new posts, the operator log, #hq announcements, and every card, which waits in
 * #approvals whichever surface asked. A panel conversation is told when a card goes up for it and
 * when it is decided, and every card is written to the audit log.
 */
export class Surfaces implements Approver {
  constructor(
    private slack: SlackApprover,
    private web: WebSurface,
  ) {
    slack.hooks = {
      raised: (e) => this.raised(e),
      decided: (e) => this.decided(e),
      revising: (e) => (e.thread && isWeb(e.thread) ? this.web.revisingPending(e.thread, e.id) : undefined),
      revised: (e) => (e.thread && isWeb(e.thread) ? this.web.revisedPending(e.thread, e.id, e.what) : undefined),
    };
  }

  private async raised(e: CardEvent): Promise<void> {
    audit({ event: "card-raised", requester: e.origin?.requester, card: e.id, what: e.what, surface: isWeb(e.thread) ? "web" : "slack" });
    if (e.thread && isWeb(e.thread)) await this.web.pending(e.thread, e.id, e.what, e.choices);
  }

  private async decided(e: CardEvent & { value: string; by: string; reason?: string }): Promise<void> {
    const value = e.by === "expiry" ? "expired" : e.value;
    const by = deciderLabel(e.by);
    audit({ event: "card-decided", requester: e.origin?.requester, card: e.id, what: e.what, decision: value, by, reason: e.reason, surface: isWeb(e.thread) ? "web" : "slack" });
    if (e.thread && isWeb(e.thread)) await this.web.decided(e.thread, e.id, value, { by, reason: e.reason, held: e.held, hours: this.slack.expiryHours });
  }

  reply(to: ReplyTarget, text: string): Promise<void> {
    return isWeb(to) ? this.web.reply(to, text) : this.slack.reply(to, text);
  }

  post(channel: string, text: string): Promise<ReplyTarget | undefined> {
    return this.slack.post(channel, text);
  }

  shareFile(to: ReplyTarget, file: SharedFile): Promise<void> {
    return isWeb(to) ? this.web.shareFile(to, file) : this.slack.shareFile(to, file);
  }

  offerDocument(to: ReplyTarget, offer: DocOffer): Promise<void> {
    return isWeb(to) ? this.web.offerDocument(to, offer) : this.slack.offerDocument(to, offer);
  }

  ask(to: ReplyTarget, spec: AskSpec): Promise<void> {
    return isWeb(to) ? this.web.ask(to, spec) : this.slack.ask(to, spec);
  }

  saveRequested(to: ReplyTarget): void {
    if (isWeb(to)) this.web.saveRequested(to);
  }

  async working(to: ReplyTarget, agent: string, busy: boolean): Promise<void> {
    if (isWeb(to)) await this.web.working(to, agent, busy);
  }

  log(text: string, detail?: string): Promise<void> {
    return this.slack.log(text, detail);
  }

  announce(text: string): Promise<void> {
    return this.slack.announce(text);
  }

  approveAction(req: ActionRequest): Promise<Verdict> {
    return this.slack.approveAction(req);
  }

  approveDiff(req: DiffRequest): Promise<Decision> {
    return this.slack.approveDiff(req);
  }

  chooseFallback(req: FallbackRequest): Promise<FallbackChoice> {
    return this.slack.chooseFallback(req);
  }

  approveSave(req: SaveRequest): Promise<Decision> {
    return this.slack.approveSave(req);
  }

  approveBudget(req: BudgetRequest): Promise<BudgetChoice> {
    return this.slack.approveBudget(req);
  }

  closeBudget(id: string, note: string): Promise<void> {
    return this.slack.closeBudget(id, note);
  }
}
