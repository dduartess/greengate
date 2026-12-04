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
    title: "Example failure",
    body: "Finding body.",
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
  test("accepts a finding on a diff line", () => {
    expect(checkEvidence(finding(), INDEX).ok).toBe(true);
  });

  test("rejects a file outside the diff", () => {
    const result = checkEvidence(finding({ file: "src/b.ts" }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("not in diff");
  });

  test("rejects a line outside the diff", () => {
    const result = checkEvidence(finding({ line: 99 }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("not in the diff");
  });

  test("rejects the wrong side", () => {
    const result = checkEvidence(finding({ line: 4, side: "LEFT" }), INDEX);
    expect(result.ok).toBe(false);
  });

  test("a refuted finding needs no location", () => {
    const result = checkEvidence(finding({ file: "src/outside.ts", status: "refuted" }), INDEX);
    expect(result.ok).toBe(true);
  });

  test("rejects empty evidence", () => {
    const result = checkEvidence(finding({ evidence: { kind: "diff", snippet: "   " } }), INDEX);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("empty");
  });

  test("rejects incomplete command evidence", () => {
    const result = checkEvidence(
      finding({
        evidence: { kind: "command", command: { cmd: "bun test", output: "", exitCode: 1 } },
      }),
      INDEX,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("command");
  });
});
