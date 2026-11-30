import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";

/**
 * Files offered on a card that are not in the document library: an image or a
 * table a run sends as it is on disk. The run's worktree is removed when the run
 * ends, so the file is copied here when it is offered, and read from here when
 * the user taps Download. Kept under data/team/, not data/documents/, which
 * documents.ts alone writes.
 *
 *   control-panel/data/team/outbox/<token>/<name>
 */

export const OUTBOX = path.join(DATA_DIR, "outbox");
const TOKEN = /^[0-9a-f-]{36}$/;

/** Copies a file into the outbox and returns the token a card's button carries. */
export function holdFile(abs: string, name: string): string {
  const token = randomUUID();
  const dir = path.join(OUTBOX, token);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(abs, path.join(dir, path.basename(name)));
  return token;
}

/** The held file for a token, or undefined when it is gone or the token is not one of ours. */
export function heldFile(token: string): { name: string; path: string } | undefined {
  if (!TOKEN.test(token)) return undefined;
  const dir = path.join(OUTBOX, token);
  try {
    const name = fs.readdirSync(dir)[0];
    return name ? { name, path: path.join(dir, name) } : undefined;
  } catch {
    return undefined;
  }
}

/** Removes held files older than `days`. Returns how many went. */
export function pruneOutbox(days = 30, now = Date.now()): number {
  let n = 0;
  let entries: string[];
  try {
    entries = fs.readdirSync(OUTBOX);
  } catch {
    return 0;
  }
  for (const e of entries) {
    const dir = path.join(OUTBOX, e);
    try {
      if (now - fs.statSync(dir).mtimeMs > days * 86_400_000) {
        fs.rmSync(dir, { recursive: true, force: true });
        n++;
      }
    } catch {
      /* gone already */
    }
  }
  return n;
}
