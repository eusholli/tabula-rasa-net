import { COMPANY_NAME } from "@/server/paths";

// What Chrome needs to offer Install: the panel then runs in its own window with its own Dock icon,
// and the result notifier puts the count of unread answers on that icon. No service worker.
// A plain route rather than app/manifest.ts, whose automatic link fetches without credentials: on a
// server Caddy's login covers every path, so the layout links this one with use-credentials.
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
    name: `${COMPANY_NAME} Console`,
    short_name: COMPANY_NAME,
    description: "How the marketing team and the plan are doing",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2f5cff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
