export type Capability = "tools" | "json" | "vision" | "resume" | "mcp";

export interface Usage {
  uncachedInput: number;
  cachedInput: number;
  cacheCreation: number;
  output: number;
  costUsd?: number;
}

export interface ProviderDetection {
  installed: boolean;
  authenticated: boolean | null;
  version?: string;
  defaultModel?: string;
  detail?: string;
}

export interface RunBudget {
  maxUsd: number;
  maxMinutes: number;
  maxSteps: number;
}

export interface RunRequest {
  model: string;
  system: string;
  context: string;
  tools?: readonly string[];
  cwd: string;
  budget: RunBudget;
  outputSchema?: unknown;
  signal?: AbortSignal;
}

export type ProviderEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; name: string; args: unknown }
  | { type: "tool_result"; ok: boolean; output: string }
  | { type: "usage"; usage: Usage }
  | { type: "done"; text: string }
  | { type: "error"; code: string; message: string };

export interface Provider {
  readonly id: string;
  readonly capabilities: ReadonlySet<Capability>;
  detect(): Promise<ProviderDetection>;
  run(request: RunRequest): AsyncIterable<ProviderEvent>;
}
