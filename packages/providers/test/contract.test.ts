import { describe, expect, test } from "bun:test";
import { claudeProvider, codexProvider, findProvider, providers } from "../src/index";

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

  test("real adapters are executable, not placeholders", () => {
    for (const provider of [codexProvider, claudeProvider]) {
      expect(provider.capabilities.has("json")).toBe(true);
      expect(provider.run).toBeFunction();
    }
  });
});
