import { EventEmitter } from "node:events";

// In-process bus for same-process listeners (e.g. chat route noticing approvals).
// Cross-process streaming (worker -> Next server) goes through the DB, see
// app/api/events/route.ts which polls run_events under WAL.
export type BusEvent =
  | { kind: "run_event"; runId: number; level: string; message: string; ts: string }
  | { kind: "run_status"; runId: number; status: string }
  | { kind: "approval_requested"; actionItemId: number }
  | { kind: "action_updated"; actionItemId: number; status: string };

const globalForBus = globalThis as unknown as { __cpBus?: EventEmitter };

export const bus = globalForBus.__cpBus ?? (globalForBus.__cpBus = new EventEmitter());
bus.setMaxListeners(100);

export function emitBus(e: BusEvent): void {
  bus.emit("event", e);
}
