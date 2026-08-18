// The two status axes, rendered: execution states (runs, actions) and
// performance flags (metrics vs targets).
//
// Colors come from the four .flag-* classes in app/globals.css, not from
// per-badge Tailwind utilities, so the flag language has exactly one
// definition. The brand palette has no green and no red, so severity is
// carried by blue (target met) → ink (on track) → outlined amber (watch) →
// solid amber (alert), with neutral reserved for the absence of a signal.
// Glyphs are mono characters rather than emoji: emoji render at a different
// size and weight per platform and break the monospace alignment.
const MAP: Record<string, { glyph: string; label: string; cls: string }> = {
  running: { glyph: "▶", label: "Active", cls: "flag-met" },
  executing: { glyph: "▶", label: "Executing", cls: "flag-met" },
  target_met: { glyph: "◆", label: "Target met", cls: "flag-met" },
  on_track: { glyph: "●", label: "On track", cls: "flag-ok" },
  completed: { glyph: "✓", label: "Completed", cls: "flag-ok" },
  executed: { glyph: "✓", label: "Executed", cls: "flag-ok" },
  approved: { glyph: "✓", label: "Approved", cls: "flag-ok" },
  watch: { glyph: "▲", label: "Watch", cls: "flag-watch" },
  awaiting_approval: { glyph: "▲", label: "Pending approval", cls: "flag-watch" },
  proposed: { glyph: "▲", label: "Pending approval", cls: "flag-watch" },
  alert: { glyph: "■", label: "Alert", cls: "flag-alert" },
  blocked: { glyph: "■", label: "Blocked", cls: "flag-alert" },
  failed: { glyph: "■", label: "Failed", cls: "flag-alert" },
  no_target: { glyph: "○", label: "No target", cls: "flag-none" },
  queued: { glyph: "○", label: "Queued", cls: "flag-none" },
  idle: { glyph: "○", label: "Idle", cls: "flag-none" },
  rejected: { glyph: "✕", label: "Rejected", cls: "flag-none" },
};

export function StatusBadge({ s }: { s: string }) {
  const { glyph, label, cls } = MAP[s] ?? { glyph: "○", label: s, cls: "flag-none" };
  return (
    <span className={`flag ${cls}`}>
      <span aria-hidden="true">{glyph}</span>
      {label}
    </span>
  );
}
