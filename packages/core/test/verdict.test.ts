import { describe, expect, test } from "bun:test";
import type { Finding } from "../src/contracts/finding";
import { decideVerdict } from "../src/verdict";

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "F-001",
    lens: "correctness",
    severity: "important",
    title: "Example failure",
    body: "Finding body.",
    file: "src/a.ts",
    line: 2,
    side: "RIGHT",
    evidence: { kind: "diff", snippet: "+const b = 3;" },
    confidence: 0.8,
    status: "confirmed",
    ...overrides,
  };
}

describe("decideVerdict", () => {
  test("GO without findings and with green gates", () => {
    const result = decideVerdict({
      findings: [],
      gates: [{ name: "typecheck", ok: true }],
    });
    expect(result.verdict).toBe("GO");
    expect(result.blocking).toEqual([]);
  });

  test("INCONCLUSIVE wins over gates and findings", () => {
    const result = decideVerdict({
      findings: [finding({ severity: "critical" })],
      gates: [{ name: "test", ok: false }],
      inconclusiveReasons: ["provider unavailable"],
    });
    expect(result.verdict).toBe("INCONCLUSIVE");
    expect(result.reasons).toEqual(["provider unavailable"]);
  });

  test("a failed gate becomes NO-GO", () => {
    const result = decideVerdict({
      findings: [],
      gates: [{ name: "test", ok: false, detail: "2 failures" }],
    });
    expect(result.verdict).toBe("NO-GO");
    expect(result.reasons[0]).toContain("gate test failed");
  });

  test("a confirmed blocking finding becomes NO-GO", () => {
    const result = decideVerdict({ findings: [finding()] });
    expect(result.verdict).toBe("NO-GO");
    expect(result.blocking).toHaveLength(1);
  });

  test("a refuted finding does not block", () => {
    const result = decideVerdict({ findings: [finding({ status: "refuted" })] });
    expect(result.verdict).toBe("GO");
  });

  test("an unconfirmed finding does not block", () => {
    const result = decideVerdict({ findings: [finding({ status: "unconfirmed" })] });
    expect(result.verdict).toBe("GO");
  });

  test("minor does not block by default", () => {
    const result = decideVerdict({ findings: [finding({ severity: "minor" })] });
    expect(result.verdict).toBe("GO");
  });

  test("failOn can include minor", () => {
    const result = decideVerdict({
      findings: [finding({ severity: "minor" })],
      failOn: ["critical", "important", "minor"],
    });
    expect(result.verdict).toBe("NO-GO");
  });
});
