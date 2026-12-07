import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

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

  test("review with the fake provider returns a GO verdict", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-cli-"));
    const result = Bun.spawnSync(
      [
        "bun",
        cli,
        "review",
        "--diff",
        fixture,
        "--provider",
        "fake",
        "--format",
        "json",
        "--repo",
        repo,
        "--out",
        join(repo, "report.md"),
        "--no-history",
      ],
      { cwd: root, stdout: "pipe", stderr: "pipe" },
    );

    expect(result.exitCode).toBe(0);
    const json = JSON.parse(result.stdout.toString());
    expect(json.verdict).toBe("GO");
    expect(json.lensRuns[0].provider).toBe("fake");
    expect(json.findings).toEqual([]);
    expect(json.usage.costUsd).toBe(0);
  });

  test("init writes the pipeline once", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-init-"));
    const first = Bun.spawnSync(["bun", cli, "init", "--repo", repo], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const second = Bun.spawnSync(["bun", cli, "init", "--repo", repo], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });

    expect(first.exitCode).toBe(0);
    expect(first.stdout.toString()).toContain("created .greengate.yml");
    expect(second.stdout.toString()).toContain("kept    .greengate.yml");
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
