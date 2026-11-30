import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const appRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // The server build writes into a staging directory and swaps it in only once
  // it succeeds, so the running console never serves a half-written build and a
  // failed one leaves it untouched (deploy/sync-company.sh). Unset, it is .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // better-sqlite3 is a native module: keep it out of the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  // Repo root also has package-lock.json files (website/): pin Turbopack here.
  turbopack: { root: appRoot },
};

export default nextConfig;
