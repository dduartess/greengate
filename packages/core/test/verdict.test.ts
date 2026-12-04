import { describe, expect, test } from "bun:test";
import type { Finding } from "../src/contracts/finding";
import { decideVerdict } from "../src/verdict";

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "F-001",
    lens: "correctness",
    severity: "important",
    title: "Falha de exemplo",
    body: "Corpo do achado.",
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
  test("GO sem achados e com gates verdes", () => {
    const result = decideVerdict({
      findings: [],
      gates: [{ name: "typecheck", ok: true }],
    });
    expect(result.verdict).toBe("GO");
    expect(result.blocking).toEqual([]);
  });

  test("INCONCLUSIVE vence gate e achado", () => {
    const result = decideVerdict({
      findings: [finding({ severity: "critical" })],
      gates: [{ name: "test", ok: false }],
      inconclusiveReasons: ["provedor indisponível"],
    });
    expect(result.verdict).toBe("INCONCLUSIVE");
    expect(result.reasons).toEqual(["provedor indisponível"]);
  });

  test("gate vermelho vira NO-GO", () => {
    const result = decideVerdict({
      findings: [],
      gates: [{ name: "test", ok: false, detail: "2 falhas" }],
    });
    expect(result.verdict).toBe("NO-GO");
    expect(result.reasons[0]).toContain("gate test falhou");
  });

  test("achado confirmado bloqueante vira NO-GO", () => {
    const result = decideVerdict({ findings: [finding()] });
    expect(result.verdict).toBe("NO-GO");
    expect(result.blocking).toHaveLength(1);
  });

  test("achado refutado não bloqueia", () => {
    const result = decideVerdict({ findings: [finding({ status: "refuted" })] });
    expect(result.verdict).toBe("GO");
  });

  test("achado não confirmado não bloqueia", () => {
    const result = decideVerdict({ findings: [finding({ status: "unconfirmed" })] });
    expect(result.verdict).toBe("GO");
  });

  test("minor não bloqueia por padrão", () => {
    const result = decideVerdict({ findings: [finding({ severity: "minor" })] });
    expect(result.verdict).toBe("GO");
  });

  test("failOn configurável inclui minor", () => {
    const result = decideVerdict({
      findings: [finding({ severity: "minor" })],
      failOn: ["critical", "important", "minor"],
    });
    expect(result.verdict).toBe("NO-GO");
  });
});
