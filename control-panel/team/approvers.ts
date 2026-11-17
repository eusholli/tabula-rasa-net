import { emailOf as cachedEmailOf, idOf as cachedIdOf, remember } from "./people.ts";

/**
 * Who may approve: the roster's `slack.approvers`, each entry an email or a Slack member id.
 *
 * An email is the easier entry to administer, and it is the identity the panel already carries
 * (identity.ts), so a panel login matches an email entry directly. Slack speaks in member ids, so
 * an email entry is resolved to its member once, at Slack start (resolveApprovers), with
 * users.lookupByEmail, and cached in people.json both ways. A member id still works, for a guest
 * or a member whose email Slack hides.
 *
 * An empty list means anyone may approve, as it always has. A list that is not empty never means
 * anyone: an email Slack cannot find approves nobody on Slack, rather than opening the gate.
 */

export type EmailOf = (slackId: string) => string | undefined;
export type IdOf = (email: string) => string | undefined;

const norm = (s: string) => s.trim().toLowerCase();

/** An entry is an email when it has an @; anything else is a Slack member id. */
export function isEmailEntry(entry: string): boolean {
  return entry.includes("@");
}

/** May this Slack member approve? */
export function approvesSlack(entries: string[], slackId: string, emailOf: EmailOf = cachedEmailOf, idOf: IdOf = cachedIdOf): boolean {
  if (entries.length === 0) return true;
  for (const e of entries) {
    if (!isEmailEntry(e)) {
      if (e === slackId) return true;
      continue;
    }
    const want = norm(e);
    if (idOf(want) === slackId) return true;
    const got = emailOf(slackId);
    if (got && norm(got) === want) return true;
  }
  return false;
}

/** May this panel login (an email) approve? An id entry counts when its Slack email is known and matches. */
export function approvesEmail(entries: string[], email: string, emailOf: EmailOf = cachedEmailOf): boolean {
  if (entries.length === 0) return true;
  const mine = norm(email);
  if (!mine) return false;
  return entries.some((e) => {
    if (isEmailEntry(e)) return norm(e) === mine;
    const got = emailOf(e);
    return !!got && norm(got) === mine;
  });
}

/** The approvers' Slack member ids, for invites and direct messages: id entries, and email entries resolved so far. */
export function approverIds(entries: string[], idOf: IdOf = cachedIdOf): string[] {
  const out = entries.flatMap((e) => (isEmailEntry(e) ? (idOf(norm(e)) ?? []) : [e]));
  return [...new Set(out)];
}

/** The approvers' emails, for the panel: email entries, and id entries whose email is known. */
export function approverEmails(entries: string[], emailOf: EmailOf = cachedEmailOf): string[] {
  const out = entries.flatMap((e) => (isEmailEntry(e) ? [norm(e)] : (emailOf(e)?.toLowerCase() ?? [])));
  return [...new Set(out)];
}

/**
 * Resolve each email entry to its Slack member with `lookup` (users.lookupByEmail), recording the
 * pair in people.json. Returns the emails Slack could not find, so the caller can say so.
 */
export async function resolveApprovers(entries: string[], lookup: (email: string) => Promise<string | undefined>, record: (id: string, email: string) => void = remember): Promise<string[]> {
  const missing: string[] = [];
  for (const e of entries.filter(isEmailEntry)) {
    const email = norm(e);
    try {
      const id = await lookup(email);
      if (id) record(id, email);
      else missing.push(email);
    } catch {
      missing.push(email);
    }
  }
  return missing;
}
