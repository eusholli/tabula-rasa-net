// Times in the user's words. The panel runs on the server, so "today" is the server's day;
// the console and the team share one host, which is the clock the schedule runs on.

const DAY = 86_400_000;

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(now)) / DAY);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  if (diff > 1 && diff < 7)
    return d.toLocaleDateString("en-GB", { weekday: "long" });
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "today at 07:00", "Friday at 16:00", "4 December at 08:00". */
export function whenLabel(iso: string, now = new Date()): string {
  return `${dayLabel(iso, now)} at ${timeLabel(iso)}`;
}

/** "5 minutes ago", "3 hours ago", "yesterday", "2 November". */
export function agoLabel(iso: string, now = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (ms < 90_000) return "just now";
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} minutes ago`;
  if (ms < 12 * 3_600_000) return `${Math.round(ms / 3_600_000)} hours ago`;
  return dayLabel(iso, now);
}
