// The two status axes, rendered: execution states (runs, actions) and
// performance flags (metrics vs targets). Colors follow the agreed flag language.
const MAP: Record<string, { icon: string; label: string; cls: string }> = {
  running: { icon: "🟢", label: "Active", cls: "border-green-300 bg-green-50 text-green-800" },
  on_track: { icon: "🟢", label: "On track", cls: "border-green-300 bg-green-50 text-green-800" },
  awaiting_approval: {
    icon: "🟡",
    label: "Pending approval",
    cls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  proposed: {
    icon: "🟡",
    label: "Pending approval",
    cls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  watch: { icon: "🟡", label: "Watch", cls: "border-amber-300 bg-amber-50 text-amber-800" },
  blocked: { icon: "🔴", label: "Blocked", cls: "border-red-300 bg-red-50 text-red-800" },
  failed: { icon: "🔴", label: "Failed", cls: "border-red-300 bg-red-50 text-red-800" },
  alert: { icon: "🔴", label: "Alert", cls: "border-red-300 bg-red-50 text-red-800" },
  target_met: { icon: "🔵", label: "Target met", cls: "border-blue-300 bg-blue-50 text-blue-800" },
  no_target: { icon: "⚪", label: "No target", cls: "border-gray-300 bg-gray-50 text-gray-600" },
  completed: { icon: "✅", label: "Completed", cls: "border-gray-300 bg-gray-50 text-gray-700" },
  executed: { icon: "✅", label: "Executed", cls: "border-gray-300 bg-gray-50 text-gray-700" },
  approved: { icon: "✅", label: "Approved", cls: "border-gray-300 bg-gray-50 text-gray-700" },
  queued: { icon: "⚪", label: "Queued", cls: "border-gray-300 bg-gray-50 text-gray-600" },
  idle: { icon: "⚪", label: "Idle", cls: "border-gray-300 bg-gray-50 text-gray-600" },
  rejected: { icon: "✖️", label: "Rejected", cls: "border-gray-300 bg-gray-50 text-gray-600" },
  executing: { icon: "🟢", label: "Executing", cls: "border-green-300 bg-green-50 text-green-800" },
};

export function StatusBadge({ s }: { s: string }) {
  const { icon, label, cls } = MAP[s] ?? {
    icon: "⚪",
    label: s,
    cls: "border-gray-300 bg-gray-50 text-gray-600",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${cls}`}>
      {icon} {label}
    </span>
  );
}
