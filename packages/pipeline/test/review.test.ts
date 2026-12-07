import { describe, expect, test } from "bun:test";
import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";
import { LENSES } from "../src/lens";
import { ProviderRunError, runReview } from "../src/review";

const FINDING = {
  severity: "critical",
  title: "Lost update",
  body: "Two writers overwrite the same row.",
  file: "src/b.ts",
  line: 7,
  side: "LEFT",
  evidence: { kind: "symbol", symbol: "saveAccount" },
  confidence: 0.9,
};

function stub(text: string, usageCost?: number): Provider {
  return {
    id: "stub",
    capabilities: new Set(["json"]),
    async detect() {
      return { installed: true, authenticated: true };
    },
    async *run(_request: RunRequest): AsyncIterable<ProviderEvent> {
      if (usageCost !== undefined) {
        yield {
          type: "usage",
          usage: {
            uncachedInput: 10,
            cachedInput: 0,
            cacheCreation: 0,
            output: 5,
            costUsd: usageCost,
          },
        };
      }
      yield { type: "done", text };
    },
  };
}

const input = {
  lens: LENSES.correctness,
  patch: "diff --git a/src/b.ts b/src/b.ts\n",
  model: "stub-1",
  cwd: ".",
  budget: { maxUsd: 1, maxMinutes: 1, maxSteps: 1 },
};

describe("runReview", () => {
  test("returns validated findings and usage", async () => {
    const result = await runReview({
      ...input,
      provider: stub(JSON.stringify({ findings: [FINDING] }), 0.02),
    });
    expect(result.findings[0]?.title).toBe("Lost update");
    expect(result.usage?.costUsd).toBe(0.02);
  });

  test("fails when the provider reports an error", async () => {
    const provider: Provider = {
      ...stub(""),
      async *run(): AsyncIterable<ProviderEvent> {
        yield { type: "error", code: "FAILED", message: "boom" };
      },
    };
    expect(runReview({ ...input, provider })).rejects.toThrow(ProviderRunError);
  });

  test("fails when the spend exceeds the budget", async () => {
    const result = runReview({
      ...input,
      provider: stub('{"findings":[]}', 2),
    });
    expect(result).rejects.toThrow(/budget exceeded/);
  });
});
