// Serializable shapes of the API payloads (dates arrive as ISO strings over JSON).
export interface SyncInfo {
  keys: string[];
  skipped: boolean;
  syncedAt: string;
}
