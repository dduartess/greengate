import { describe, expect, test } from "bun:test";
import type { RunRequest } from "@greengate/core";
import { claudeProvider, codexProvider, findProvider, providers } from "../src/index";

const request: RunRequest = {
  model: "model",
  system: "system",
  context: "context",
  cwd: ".",
  budget: { maxUsd: 1, maxMinutes: 1, maxSteps: 1 },
};

describe("provider contract", () => {
  for (const provider of providers) {
    test(`${provider.id} declares id, capabilities and detect`, async () => {
      expect(provider.id.length).toBeGreaterThan(0);
      expect(provider.capabilities.size).toBeGreaterThan(0);
      const detection = await provider.detect();
      expect(typeof detection.installed).toBe("boolean");
    });
  }

  test("findProvider finds by id", () => {
    expect(findProvider("fake")?.id).toBe("fake");
    expect(findProvider("missing")).toBeUndefined();
  });

  test("an adapter without execution returns a clear error", async () => {
    for (const provider of [codexProvider, claudeProvider]) {
      const events = [];
      for await (const event of provider.run(request)) events.push(event);
      expect(events[0]).toMatchObject({ type: "error", code: "NOT_IMPLEMENTED" });
    }
  });
});
