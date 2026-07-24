// Serializable shapes of the API payloads (dates arrive as ISO strings over JSON).
export interface Kpi {
  key: string;
  label: string;
  display: string;
  value: number;
  unit?: string;
  flag: "on_track" | "watch" | "alert" | "target_met";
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
  flag: "on_track" | "watch" | "alert" | "target_met";
  details: ArtifactDetail[];
}

export interface SyncInfo {
  keys: string[];
  skipped: boolean;
  syncedAt: string;
}

export interface DashboardData {
  kpis: Kpi[];
  artifacts: ArtifactStatus[];
  sync: SyncInfo;
}
