export interface AdapterInput {
  runId: number;
  params: Record<string, unknown>;
}

export interface AdapterOutput {
  digest: string;
  artifacts?: string[];
}

export type Adapter = (input: AdapterInput) => Promise<AdapterOutput>;
