import { describe, expect, test } from "bun:test";
import { evaluateDocs } from "./docs-impact";

describe("evaluateDocs", () => {
  test("accepts a PR without code", () => {
    const result = evaluateDocs(["docs/adr/0001.md"]);
    expect(result.ok).toBe(true);
    expect(result.reason).toContain("no code change");
  });

  test("requires docs when code changes", () => {
    const result = evaluateDocs(["packages/core/src/verdict.ts"]);
    expect(result.ok).toBe(false);
    expect(result.codeFiles).toEqual(["packages/core/src/verdict.ts"]);
  });

  test("accepts code with docs in the same commit", () => {
    const result = evaluateDocs(["packages/core/src/verdict.ts", "docs/architecture/harness.md"]);
    expect(result.ok).toBe(true);
  });

  test("accepts a declared waiver", () => {
    const result = evaluateDocs(
      ["scripts/check-docs.ts"],
      ["docs: adjust message\n\nDocs-Impact: none"],
    );
    expect(result.ok).toBe(true);
    expect(result.waived).toBe(true);
  });

  test("test and fixture do not count as code", () => {
    const result = evaluateDocs([
      "packages/core/test/verdict.test.ts",
      "packages/cli/test/fixtures/simple.patch",
    ]);
    expect(result.ok).toBe(true);
  });

  test("workflow and config count as code", () => {
    const result = evaluateDocs([".github/workflows/ci.yml", "tsconfig.json"]);
    expect(result.ok).toBe(false);
    expect(result.codeFiles).toHaveLength(2);
  });
});
