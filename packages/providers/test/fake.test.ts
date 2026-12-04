import { describe, expect, test } from "bun:test";
import type { RunRequest } from "@greengate/core";
import { fakeProvider } from "../src/fake";

const request: RunRequest = {
  model: "fake-1",
  system: "sistema",
  context: "contexto",
  cwd: ".",
  budget: { maxUsd: 1, maxMinutes: 1, maxSteps: 1 },
};

describe("fakeProvider", () => {
  test("detecta como pronto", async () => {
    const detection = await fakeProvider.detect();
    expect(detection.installed).toBe(true);
    expect(detection.authenticated).toBe(true);
    expect(detection.defaultModel).toBe("fake-1");
  });

  test("emite uso e conclusão determinísticos", async () => {
    const events = [];
    for await (const event of fakeProvider.run(request)) events.push(event);

    expect(events).toHaveLength(2);
    expect(events[0]?.type).toBe("usage");
    expect(events[1]?.type).toBe("done");
    if (events[1]?.type === "done") {
      expect(JSON.parse(events[1].text)).toEqual({ model: "fake-1", ok: true });
    }
  });
});
