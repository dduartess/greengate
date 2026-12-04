import { describe, expect, test } from "bun:test";
import { checkArchitecture } from "./architecture";

describe("checkArchitecture", () => {
  test("core cannot import another package", () => {
    const violations = checkArchitecture([
      { path: "packages/core/src/index.ts", content: 'import { x } from "@greengate/providers";' },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain("cannot import");
  });

  test("cli can import all three packages", () => {
    const violations = checkArchitecture([
      {
        path: "packages/cli/src/index.ts",
        content:
          'import { a } from "@greengate/core"; import { b } from "@greengate/pipeline"; import { c } from "@greengate/providers";',
      },
    ]);
    expect(violations).toEqual([]);
  });

  test("providers cannot import pipeline", () => {
    const violations = checkArchitecture([
      {
        path: "packages/providers/src/index.ts",
        content: 'import { parsePipeline } from "@greengate/pipeline";',
      },
    ]);
    expect(violations).toHaveLength(1);
  });

  test("nobody imports an internal path", () => {
    const violations = checkArchitecture([
      {
        path: "packages/cli/src/index.ts",
        content: 'import { x } from "../../core/src/index";',
      },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain("internal path");
  });

  test("tests are not checked", () => {
    const violations = checkArchitecture([
      {
        path: "packages/core/test/x.test.ts",
        content: 'import { x } from "@greengate/providers";',
      },
    ]);
    expect(violations).toEqual([]);
  });
});
