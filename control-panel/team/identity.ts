/**
 * Who is speaking to the team, on either surface, so every request and every decision can be
 * traced to a person (the audit log, audit.ts, and the trailers on each landing commit).
 *
 * The person is an email on both surfaces. The panel's login is the email itself: Caddy passes it
 * on as X-Panel-User, and the panel writes it beside the message. A Slack member is an id, and the
 * email is looked up once and cached (people.ts). A schedule is nobody, and is recorded as such.
 */

export type Actor =
  | { surface: "web"; email: string }
  | { surface: "slack"; slackId: string; email?: string }
  | { surface: "schedule" };

export const SCHEDULE: Actor = { surface: "schedule" };

/** The person as the record names them: the email when it is known, else the Slack member id. */
export function label(a: Actor | undefined): string {
  if (!a || a.surface === "schedule") return "schedule";
  if (a.surface === "web") return a.email;
  return a.email ?? `slack:${a.slackId}`;
}

/** The person as the operator channel names them: a Slack mention, so a click shows who it is. */
export function logWho(a: Actor | undefined): string {
  if (!a || a.surface === "schedule") return "a schedule";
  if (a.surface === "web") return `${a.email} (panel)`;
  return `<@${a.slackId}>`;
}

/**
 * May this person approve work? The roster's approvers are Slack member ids. A panel user counts
 * when their login email equals an approver's Slack email, case aside; an approver whose email is
 * unknown (the app lacks users:read.email) matches nobody on the panel. An empty list means anyone
 * may approve, as it always has. A schedule never approves.
 */
export function isApprover(a: Actor | undefined, approvers: string[], emailOf: (slackId: string) => string | undefined): boolean {
  if (!a || a.surface === "schedule") return false;
  if (approvers.length === 0) return true;
  if (a.surface === "slack") return approvers.includes(a.slackId);
  const mine = a.email.trim().toLowerCase();
  return approvers.some((id) => emailOf(id)?.trim().toLowerCase() === mine);
}

/** Two actors are the same person: the same email, or the same Slack member. */
export function samePerson(a: Actor | undefined, b: Actor | undefined): boolean {
  if (!a || !b) return false;
  const ea = a.surface === "schedule" ? undefined : a.email?.toLowerCase();
  const eb = b.surface === "schedule" ? undefined : b.email?.toLowerCase();
  if (ea && eb) return ea === eb;
  return a.surface === "slack" && b.surface === "slack" && a.slackId === b.slackId;
}
