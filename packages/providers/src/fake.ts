import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";

/**
 * Provider determinístico, sem rede. É o provedor de todo teste de CI e do
 * `review --dry-run` quando nenhum CLI real está disponível.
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
