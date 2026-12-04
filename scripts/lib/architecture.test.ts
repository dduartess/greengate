import { describe, expect, test } from "bun:test";
import { checkArchitecture } from "./architecture";

describe("checkArchitecture", () => {
  test("core não importa outro pacote", () => {
    const violations = checkArchitecture([
      { path: "packages/core/src/index.ts", content: 'import { x } from "@greengate/providers";' },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain("não pode importar");
  });

  test("cli pode importar os três pacotes", () => {
    const violations = checkArchitecture([
      {
        path: "packages/cli/src/index.ts",
        content:
          'import { a } from "@greengate/core"; import { b } from "@greengate/pipeline"; import { c } from "@greengate/providers";',
      },
    ]);
    expect(violations).toEqual([]);
  });

  test("providers não importa pipeline", () => {
    const violations = checkArchitecture([
      {
        path: "packages/providers/src/index.ts",
        content: 'import { parsePipeline } from "@greengate/pipeline";',
      },
    ]);
    expect(violations).toHaveLength(1);
  });

  test("ninguém importa caminho interno", () => {
    const violations = checkArchitecture([
      {
        path: "packages/cli/src/index.ts",
        content: 'import { x } from "../../core/src/index";',
      },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain("caminho interno");
  });

  test("teste não entra na checagem", () => {
    const violations = checkArchitecture([
      {
        path: "packages/core/test/x.test.ts",
        content: 'import { x } from "@greengate/providers";',
      },
    ]);
    expect(violations).toEqual([]);
  });
});
