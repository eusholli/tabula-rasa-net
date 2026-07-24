// Minimal access guard for mutating routes. Default posture is local-first:
// open on localhost. When CONTROL_PANEL_TOKEN is set and the request is NOT
// from localhost, require `Authorization: Bearer <token>`.
export function assertAuthorized(req: Request): Response | null {
  const token = process.env.CONTROL_PANEL_TOKEN;
  if (!token) return null;
  const host = req.headers.get("host") ?? "";
  if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) return null;
  if (req.headers.get("authorization") === `Bearer ${token}`) return null;
  return Response.json({ error: "unauthorized" }, { status: 401 });
}
