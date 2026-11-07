import { timingSafeEqual } from "node:crypto";
import fs from "node:fs";

// Who is using the panel: an email, and nothing else.
//
// On a server, Caddy's basic-auth login is the email. Caddy sets X-Panel-User to it, replacing
// whatever the browser sent, and adds X-Panel-Proof, a secret in the file PANEL_PROOF_FILE names,
// which team runs cannot read (deploy/write-site.sh). The panel trusts X-Panel-User only beside that proof: a
// team run can reach loopback ports, so without it a run could post here under an approver's login.
// CONSOLE_HOST is set on a server, so a request there with no proven login has no identity.
//
// On the Mac there is no Caddy. PANEL_USER_EMAIL in control-panel/.env.local names whoever runs it,
// and `npm run dev` binds 127.0.0.1, so nobody else on the network borrows that identity. A team
// run on the same Mac can still reach it, so a Mac panel is for one person who is also the
// approver, never for colleagues. The repo-root .env is never read here (invariant 4).

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

function asEmail(v: string | null | undefined): string | null {
  const s = (v ?? "").trim().toLowerCase();
  return s.length <= 254 && EMAIL.test(s) ? s : null;
}

// Read from a file, never the environment: every process on a box runs as one user, so a team run
// could read the console's environment under /proc, while the sandbox denies it /etc/mkt-agents/.
function proof(): string {
  const file = process.env.PANEL_PROOF_FILE;
  if (!file) return "";
  try {
    return fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8").trim();
  } catch {
    return "";
  }
}

function proven(headers: Headers): boolean {
  const want = Buffer.from(proof());
  const got = Buffer.from(headers.get("x-panel-proof") ?? "");
  return want.length > 0 && got.length === want.length && timingSafeEqual(got, want);
}

/**
 * The email of the person making this request, or null when there is none to trust. X-Panel-User
 * counts only beside the proof. On a server nothing else does; on the Mac, PANEL_USER_EMAIL does.
 */
export function panelUser(headers: Headers): string | null {
  const login = proven(headers) ? asEmail(headers.get("x-panel-user")) : null;
  if (login || process.env.CONSOLE_HOST) return login;
  return asEmail(process.env.PANEL_USER_EMAIL);
}

/** The person's email, or the 401 to answer with. */
export function requirePanelUser(req: Request): { email: string } | Response {
  const email = panelUser(req.headers);
  if (email) return { email };
  return Response.json(
    { error: process.env.CONSOLE_HOST ? "The panel cannot tell who you are: your login is not an email address, or the server is not set up to pass it on. Ask the operator." : "Set PANEL_USER_EMAIL in control-panel/.env.local to your email to write here." },
    { status: 401 },
  );
}
