import { describe, expect, test } from "bun:test";
import { indexDiff, summarizePatch } from "../src/diff";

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

describe("indexDiff", () => {
  test("indexes lines per side, including context", () => {
    const index = indexDiff(PATCH);
    const file = index.files.get("src/a.ts");

    expect(file).toBeDefined();
    expect([...(file?.left ?? [])]).toEqual([1, 2, 3]);
    expect([...(file?.right ?? [])]).toEqual([1, 2, 3, 4]);
  });

  test("does not invent a file outside the diff", () => {
    const index = indexDiff(PATCH);
    expect(index.files.has("src/b.ts")).toBe(false);
  });

  test("handles a new file", () => {
    const patch = `diff --git a/src/new.ts b/src/new.ts
new file mode 100644
--- /dev/null
+++ b/src/new.ts
@@ -0,0 +1,2 @@
+export const a = 1;
+export const b = 2;
`;
    const file = indexDiff(patch).files.get("src/new.ts");
    expect(file).toBeDefined();
    expect([...(file?.right ?? [])]).toEqual([1, 2]);
    expect([...(file?.left ?? [])]).toEqual([]);
  });
});

describe("summarizePatch", () => {
  test("counts files, additions and deletions", () => {
    const summary = summarizePatch(PATCH);
    expect(summary.files).toBe(1);
    expect(summary.additions).toBe(2);
    expect(summary.deletions).toBe(1);
    expect(summary.lines).toBeGreaterThan(0);
    expect(summary.chars).toBe(PATCH.length);
  });
});
