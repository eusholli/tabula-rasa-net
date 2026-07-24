import { brandKitAdapter } from "./brand-kit";
import { geoAuditAdapter } from "./geo-audit";
import { gtmAdapter } from "./gtm";
import type { Adapter } from "./types";

export const adapters: Record<string, Adapter> = {
  "geo-audit": geoAuditAdapter,
  gtm: gtmAdapter,
  "brand-kit": brandKitAdapter,
};

export type { Adapter, AdapterInput, AdapterOutput } from "./types";
