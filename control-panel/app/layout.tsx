import type { Metadata } from "next";
import Link from "next/link";
import { Space_Grotesk, Inter, JetBrains_Mono } from "next/font/google";
import { COMPANY_NAME } from "@/server/paths";
import { BudgetChip } from "@/components/BudgetChip";
import { SpendBadge } from "@/components/SpendBadge";
import { ResultNotifier } from "@/components/team/ResultNotifier";
import { NotifyToggle } from "@/components/team/NotifyToggle";
import "./globals.css";

// The three brand faces, self-hosted by next/font and exposed as CSS
// variables that app/globals.css maps onto --font-display / --font-body /
// --font-mono. Same families, same variable names as the Tabula Rasa website,
// so a token copied from the brand kit means the same thing in both places.
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${COMPANY_NAME} Console`,
  description: "How the marketing team and the plan are doing",
  robots: { index: false, follow: false },
};

// The user's pages, then Operations, the operator's view (sync, metric keys, outbound internals),
// always linked and always last: what happened is one click away when someone needs to know.
const NAV = [
  { href: "/", label: "Home" },
  { href: "/performance", label: "Performance" },
  { href: "/documents", label: "Documents" },
  { href: "/team", label: "Team" },
];
const OPS = { href: "/ops", label: "Operations" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* With credentials: on a server Caddy's login covers the manifest too, and without them
            Chrome gets a 401 and never offers Install. */}
        <link rel="manifest" href="/app.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body
        className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <ResultNotifier />
        <header className="border-b-2 border-neutral-300 bg-panel">
          <div className="mx-auto flex max-w-[var(--container-max)] flex-wrap items-center justify-between gap-3 px-gutter py-4">
            <div className="flex items-baseline gap-3">
              <span className="wordmark text-h4">Tabula Rasa</span>
              <span className="tag-lockup text-micro text-neutral-600">{COMPANY_NAME}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SpendBadge />
              <BudgetChip />
              <NotifyToggle />
            </div>
            <nav className="flex flex-wrap gap-x-5 gap-y-1 text-small">
              {[...NAV, OPS].map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="text-neutral-600 transition-colors hover:text-primary"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-[var(--container-max)] px-gutter py-8">{children}</main>
      </body>
    </html>
  );
}
