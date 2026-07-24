import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { loadEnv } from "../env";
import * as schema from "./schema";

loadEnv();

const dbPath =
  process.env.CONTROL_DB_PATH ?? path.join(process.cwd(), "data", "control.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

function createDb() {
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL"); // worker process writes while Next reads
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

// Survive Next.js dev-server HMR module reloads without leaking connections.
const globalForDb = globalThis as unknown as { __cpDb?: ReturnType<typeof createDb> };

export const db = globalForDb.__cpDb ?? (globalForDb.__cpDb = createDb());
export { schema };
