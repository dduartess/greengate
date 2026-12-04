import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";
import { detectBinary } from "./detect";

export const claudeProvider: Provider = {
  id: "claude",
  capabilities: new Set(["tools", "json"]),
  async detect() {
    return detectBinary("claude");
  },
  async *run(_request: RunRequest): AsyncIterable<ProviderEvent> {
    yield {
      type: "error",
      code: "NOT_IMPLEMENTED",
      message: "adapter claude: execução entra no M0",
    };
  },
};
