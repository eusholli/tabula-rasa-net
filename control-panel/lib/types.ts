// Serializable shapes of the API payloads (dates arrive as ISO strings over JSON).
export interface Kpi {
  key: string;
  label: string;
  display: string;
  value: number;
  unit?: string;
  flag: "on_track" | "watch" | "alert" | "target_met" | "no_target";
  target?: number;
  capturedAt?: string;
}

export interface ArtifactDetail {
  label: string;
  value: string;
}

export interface ArtifactStatus {
  id: string;
  name: string;
  updatedAt: string | null;
  ageDays: number | null;
  flag: "on_track" | "watch" | "alert" | "target_met" | "no_target";
  details: ArtifactDetail[];
}

export interface SyncInfo {
  keys: string[];
  skipped: boolean;
  syncedAt: string;
}

// CMO briefing summary (parsed from research/<slug>/cmo/<date>.md; see
// server/state/briefing.ts). Parsed deterministically, never LLM-generated.
export interface BriefingStatusRow {
  metric: string;
  value: string;
  target: string;
  flag: string;
}

export interface BriefingAction {
  n: string;
  action: string;
  owner: string;
  cost: string;
  kill: string;
}

export interface BriefingSummary {
  date: string;
  title: string;
  statusRows: BriefingStatusRow[];
  actions: BriefingAction[];
  flagCounts: Record<string, number>;
}

export interface DashboardData {
  kpis: Kpi[];
  artifacts: ArtifactStatus[];
  briefing: BriefingSummary | null;
  sync: SyncInfo;
}
