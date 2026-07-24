import { spawn } from "node:child_process";
import { REPO_ROOT } from "../paths";
import { appendRunEvent } from "../state/runEvents";

const DIGEST_MAX_LINES = 200;

// Spawns a skill script as a child process from the repo root. Every output line
// becomes a run_events row (the live tail); the bounded tail becomes the digest.
// This is process-level invocation of the existing uv/PEP 723 scripts, not MCP.
export function spawnSkill(
  runId: number,
  cmd: string,
  args: string[],
): Promise<{ exitCode: number; digest: string }> {
  return new Promise((resolve, reject) => {
    appendRunEvent(runId, `$ ${cmd} ${args.join(" ")}`);
    const child = spawn(cmd, args, { cwd: REPO_ROOT, env: { ...process.env } });
    const lines: string[] = [];

    const push = (line: string, level: string) => {
      const trimmed = line.replace(/\s+$/, "");
      if (!trimmed) return;
      lines.push(trimmed);
      appendRunEvent(runId, trimmed, level);
    };

    const makeHandler = (level: string) => {
      let buf = "";
      return {
        onData(chunk: Buffer) {
          buf += chunk.toString("utf8");
          const parts = buf.split("\n");
          buf = parts.pop() ?? "";
          for (const p of parts) push(p, level);
        },
        flush() {
          if (buf.trim()) push(buf, level);
        },
      };
    };

    const out = makeHandler("info");
    const err = makeHandler("warn");
    child.stdout.on("data", out.onData);
    child.stderr.on("data", err.onData);
    child.on("error", (e) => reject(e));
    child.on("close", (code) => {
      out.flush();
      err.flush();
      resolve({ exitCode: code ?? 1, digest: lines.slice(-DIGEST_MAX_LINES).join("\n") });
    });
  });
}
