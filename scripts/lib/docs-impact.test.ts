import { describe, expect, test } from "bun:test";
import { evaluateDocs } from "./docs-impact";

describe("evaluateDocs", () => {
  test("aceita PR sem código", () => {
    const result = evaluateDocs(["docs/adr/0001.md"]);
    expect(result.ok).toBe(true);
    expect(result.reason).toContain("sem mudança de código");
  });

  test("exige docs quando o código muda", () => {
    const result = evaluateDocs(["packages/core/src/verdict.ts"]);
    expect(result.ok).toBe(false);
    expect(result.codeFiles).toEqual(["packages/core/src/verdict.ts"]);
  });

  test("aceita código com docs no mesmo commit", () => {
    const result = evaluateDocs(["packages/core/src/verdict.ts", "docs/architecture/harness.md"]);
    expect(result.ok).toBe(true);
  });

  test("aceita dispensa declarada", () => {
    const result = evaluateDocs(
      ["scripts/check-docs.ts"],
      ["docs: ajusta mensagem\n\nDocs-Impact: none"],
    );
    expect(result.ok).toBe(true);
    expect(result.waived).toBe(true);
  });

  test("teste e fixture não contam como código", () => {
    const result = evaluateDocs([
      "packages/core/test/verdict.test.ts",
      "packages/cli/test/fixtures/simple.patch",
    ]);
    expect(result.ok).toBe(true);
  });

  test("workflow e configuração contam como código", () => {
    const result = evaluateDocs([".github/workflows/ci.yml", "tsconfig.json"]);
    expect(result.ok).toBe(false);
    expect(result.codeFiles).toHaveLength(2);
  });
});
