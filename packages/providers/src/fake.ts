import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";

/**
 * Deterministic, network-free provider. It is the provider for every CI test and for
 * `review --dry-run` when no real CLI is available.
 */
export const fakeProvider: Provider = {
  id: "fake",
  capabilities: new Set(["json"]),
  async detect() {
    return {
      installed: true,
      authenticated: true,
      version: "0.0.0",
      defaultModel: "fake-1",
    };
  },
  async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
    yield {
      type: "usage",
      usage: { uncachedInput: 0, cachedInput: 0, cacheCreation: 0, output: 0, costUsd: 0 },
    };
    yield { type: "done", text: JSON.stringify({ model: request.model, ok: true }) };
  },
};
