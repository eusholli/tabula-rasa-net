import { AgentChat } from "@/components/AgentChat";

export default function AgentPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">CMO Agent</h1>
        <p className="text-sm text-gray-500">
          Your digital-twin advisor. It reads the same deterministic dashboard state you see,
          recommends next steps, and parks high-impact actions for your approval.
        </p>
      </div>
      <AgentChat />
    </div>
  );
}
