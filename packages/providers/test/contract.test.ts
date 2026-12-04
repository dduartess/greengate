import { describe, expect, test } from "bun:test";
import type { RunRequest } from "@greengate/core";
import { claudeProvider, codexProvider, findProvider, providers } from "../src/index";

const request: RunRequest = {
  model: "modelo",
  system: "sistema",
  context: "contexto",
  cwd: ".",
  budget: { maxUsd: 1, maxMinutes: 1, maxSteps: 1 },
};

describe("contrato de provider", () => {
  for (const provider of providers) {
    test(`${provider.id} declara id, capacidades e detect`, async () => {
      expect(provider.id.length).toBeGreaterThan(0);
      expect(provider.capabilities.size).toBeGreaterThan(0);
      const detection = await provider.detect();
      expect(typeof detection.installed).toBe("boolean");
    });
  }

  test("findProvider encontra por id", () => {
    expect(findProvider("fake")?.id).toBe("fake");
    expect(findProvider("inexistente")).toBeUndefined();
  });

  test("adapter sem execução devolve erro claro", async () => {
    for (const provider of [codexProvider, claudeProvider]) {
      const events = [];
      for await (const event of provider.run(request)) events.push(event);
      expect(events[0]).toMatchObject({ type: "error", code: "NOT_IMPLEMENTED" });
    }
  });
});
