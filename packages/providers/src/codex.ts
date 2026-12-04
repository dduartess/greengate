import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";
import { detectBinary } from "./detect";

export const codexProvider: Provider = {
  id: "codex",
  capabilities: new Set(["tools", "json"]),
  async detect() {
    return detectBinary("codex");
  },
  async *run(_request: RunRequest): AsyncIterable<ProviderEvent> {
    yield {
      type: "error",
      code: "NOT_IMPLEMENTED",
      message: "adapter codex: execução entra no M0",
    };
  },
};
