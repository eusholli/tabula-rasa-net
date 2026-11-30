import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";
import { label, type Actor } from "./identity.ts";

/**
 * Who asked for what, and who agreed to it. One JSON line per event in data/team/audit.jsonl,
 * appended and never rewritten, and the same two names on every commit that lands work
 * (`trailers`), so the record survives in git when the box's data does not.
 *
 *   card-raised     an approval card went to #approvals for a person's request
 *   card-decided    someone pressed a button on it, or it expired
 *   save-requested  someone without approval rights asked to save; a card was raised
 *   saved           a conversation's changes were saved on an approver's word
 *   landed          work landed on the approved branch
 *   deleted         someone deleted an archived panel conversation; this line outlives it
 */

export type AuditEvent =
  | "card-raised"
  | "card-decided"
  | "save-requested"
  | "saved"
  | "landed"
  | "deleted"
  | "setting"
  | "budget-requested"
  | "budget-granted"
  | "budget-refused"
  | "budget-expired"
  | "budget-set";

export interface AuditLine {
  event: AuditEvent;
  /** The person whose request this is, followed back through hand-offs and agents' requests. */
  requester?: Actor;
  /** Who decided: an approver's member id or email, "expiry", or "none (class B)". */
  by?: string;
  agent?: string;
  runId?: string;
  card?: string;
  what?: string;
  decision?: string;
  sha?: string;
  /** Why a card was turned down, when the approver gave a reason. */
  reason?: string;
  /** web or slack, where the conversation is. */
  surface?: string;
  /** A budget event: dollars granted, or the day's spend and limit when asked. */
  amount?: number;
  spent?: number;
  limit?: number;
}

export function auditFile(): string {
  return path.join(DATA_DIR, "audit.jsonl");
}

export function audit(line: AuditLine): void {
  const row = { at: new Date().toISOString(), ...line, requester: line.requester ? label(line.requester) : undefined };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(auditFile(), `${JSON.stringify(row)}\n`);
  } catch (e) {
    console.error(`[team] audit write failed: ${(e as Error).message}`);
  }
}

export function readAudit(): Record<string, unknown>[] {
  try {
    return fs
      .readFileSync(auditFile(), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  } catch {
    return [];
  }
}

/** A trailer value holds no line break, so a crafted email cannot add a trailer of its own. */
function one(v: string): string {
  return v.replace(/[\r\n]+/g, " ").trim();
}

/**
 * The trailer block for a landing commit. `approver` is who agreed: an approver on a card, an
 * approver's word in the conversation, or none for Class B work, which lands without asking.
 */
export function trailers(requester: Actor | undefined, approver: string): string {
  return `Requested-by: ${one(label(requester))}\nApproved-by: ${one(approver)}`;
}
