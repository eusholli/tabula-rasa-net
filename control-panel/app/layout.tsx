import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY_NAME } from "@/server/paths";
import "./globals.css";

export const metadata: Metadata = {
  title: `${COMPANY_NAME} CMO Control`,
  description: "Internal control panel for the marketing agent team",
  robots: { index: false, follow: false },
};

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/runs", label: "Runs" },
  { href: "/actions", label: "Approvals" },
  { href: "/investigations", label: "Investigations" },
  { href: "/agent", label: "Agent" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-gray-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                {COMPANY_NAME}
              </span>
              <span className="font-semibold">CMO Control</span>
            </div>
            <nav className="flex gap-4 text-sm text-gray-600">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="hover:text-gray-900">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-6">{children}</main>
      </body>
    </html>
  );
}
