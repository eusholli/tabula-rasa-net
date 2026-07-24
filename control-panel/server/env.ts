import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths";

// Next.js only auto-loads .env files inside control-panel/. The LLM keys live in the
// repo-root .env (shared with the skills), so load it here. Real environment wins.
let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const candidates = [
    path.join(REPO_ROOT, ".env"),
    path.join(process.cwd(), ".env.local"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const [, key, raw] = m;
      if (key.startsWith("#") || process.env[key] !== undefined) continue;
      process.env[key] = raw.replace(/^["']|["']$/g, "");
    }
  }
}
