import { describe, expect, test } from "bun:test";
import type { Finding } from "../src/contracts/finding";
import { indexDiff } from "../src/diff";
import { checkEvidence } from "../src/evidence";

const PATCH = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,4 @@
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
 const d = 5;
`;

const INDEX = indexDiff(PATCH);

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "F-001",
    lens: "correctness",
    severity: "important",
    title: "Falha de exemplo",
    body: "Corpo do achado.",
    file: "src/a.ts",
    line: 3,
    side: "RIGHT",
    evidence: { kind: "diff", snippet: "+const b = 3;" },
    confidence: 0.8,
    status: "confirmed",
    ...overrides,
  };
}

describe("checkEvidence", () => {
  test("aceita achado em linha do diff", () => {
    expect(checkEvidence(finding(), INDEX).ok).toBe(true);
  });

  test("recusa arquivo fora do diff", () => {
    const result = checkEvidence(finding({ file: "src/b.ts" }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("fora do diff");
  });

  test("recusa linha fora do diff", () => {
    const result = checkEvidence(finding({ line: 99 }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("não está no diff");
  });

  test("recusa lado errado", () => {
    const result = checkEvidence(finding({ line: 4, side: "LEFT" }), INDEX);
    expect(result.ok).toBe(false);
  });

  test("refutado não precisa de localização", () => {
    const result = checkEvidence(finding({ file: "src/fora.ts", status: "refuted" }), INDEX);
    expect(result.ok).toBe(true);
  });

  test("recusa evidência vazia", () => {
    const result = checkEvidence(finding({ evidence: { kind: "diff", snippet: "   " } }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("vazia");
  });

  test("recusa comando incompleto", () => {
    const result = checkEvidence(
      finding({
        evidence: { kind: "command", command: { cmd: "bun test", output: "", exitCode: 1 } },
      }),
      INDEX,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("comando");
  });
});
