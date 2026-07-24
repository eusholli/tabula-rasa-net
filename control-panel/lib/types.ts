// Serializable shapes of the API payloads (dates arrive as ISO strings over JSON).
export interface RunRow {
  id: number;
  skillId: string;
  investigationId: number | null;
  status: string;
  trigger: string;
  params: Record<string, unknown> | null;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  digest: string | null;
  artifacts: string[] | null;
  error: string | null;
  createdAt: string;
}

export interface RunEventRow {
  id: number;
  runId: number;
  ts: string;
  level: string;
  message: string;
}

export interface SkillRow {
  id: string;
  name: string;
  adapter: string;
  description: string | null;
  lastRun: RunRow | null;
}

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

export interface ActionItemRow {
  id: number;
  source: string;
  title: string;
  rationale: string;
  evidence: string[] | null;
  riskTier: string;
  status: string;
  toolName: string;
  toolArgs: Record<string, unknown> | null;
  runId: number | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  result: Record<string, unknown> | null;
}

export interface InvestigationRow {
  id: number;
  title: string;
  kind: string;
  hypothesis: string | null;
  status: string;
  openedBy: string;
  openedAt: string;
  closedAt: string | null;
  summary: string | null;
}

export interface DashboardData {
  kpis: Kpi[];
  skills: SkillRow[];
  activeRun: RunRow | null;
  approvals: ActionItemRow[];
  recentActions: ActionItemRow[];
  recentRuns: RunRow[];
}
