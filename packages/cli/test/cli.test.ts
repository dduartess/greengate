import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const cli = resolve(root, "packages/cli/src/index.ts");
const fixture = resolve(root, "packages/cli/test/fixtures/simple.patch");

describe("cli", () => {
  test("review --diff --dry-run --format json", () => {
    const result = Bun.spawnSync(
      ["bun", cli, "review", "--diff", fixture, "--dry-run", "--format", "json"],
      { cwd: root, stdout: "pipe", stderr: "pipe" },
    );

    expect(result.exitCode).toBe(0);
    const json = JSON.parse(result.stdout.toString());
    expect(json.files).toEqual(["src/example.ts"]);
    expect(json.additions).toBe(2);
    expect(json.deletions).toBe(1);
    expect(json.estimatedTokens).toBeGreaterThan(0);
  });

  test("review with the fake provider returns validated findings", () => {
    const result = Bun.spawnSync(
      ["bun", cli, "review", "--diff", fixture, "--provider", "fake", "--format", "json"],
      { cwd: root, stdout: "pipe", stderr: "pipe" },
    );

    expect(result.exitCode).toBe(0);
    const json = JSON.parse(result.stdout.toString());
    expect(json.provider).toBe("fake");
    expect(json.dryRun).toBe(false);
    expect(json.findings).toEqual([]);
    expect(json.usage.costUsd).toBe(0);
  });

  test("doctor --json lists providers", () => {
    const result = Bun.spawnSync(["bun", cli, "doctor", "--json"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });

    expect(result.exitCode).toBe(0);
    const json = JSON.parse(result.stdout.toString());
    expect(json.map((provider: { id: string }) => provider.id)).toContain("fake");
  });
});
