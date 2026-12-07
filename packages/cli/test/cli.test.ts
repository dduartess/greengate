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

  test("review --pr posts once and updates on rerun", async () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-pr-"));
    Bun.spawnSync(["git", "init", "-q"], { cwd: repo });
    Bun.spawnSync(["git", "remote", "add", "origin", "https://github.com/o/r"], { cwd: repo });

    const comments: { id: number; body: string; html_url: string }[] = [];
    const diff = `diff --git a/src/example.ts b/src/example.ts
--- a/src/example.ts
+++ b/src/example.ts
@@ -1 +1 @@
-a
+b
`;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === "/repos/o/r/pulls/7") {
          if (request.headers.get("accept")?.includes("diff")) return new Response(diff);
          return Response.json({
            title: "T",
            body: "B",
            base: { ref: "main" },
            head: { sha: "abc" },
          });
        }
        if (url.pathname === "/repos/o/r/issues/7/comments" && request.method === "GET") {
          return Response.json(comments);
        }
        if (url.pathname === "/repos/o/r/issues/7/comments" && request.method === "POST") {
          const body = (await request.json()) as { body: string };
          const comment = { id: comments.length + 1, body: body.body, html_url: "https://gh/c" };
          comments.push(comment);
          return Response.json(comment);
        }
        if (url.pathname.startsWith("/repos/o/r/issues/comments/")) {
          const body = (await request.json()) as { body: string };
          const comment = comments[0];
          if (comment) comment.body = body.body;
          return Response.json(comment);
        }
        return new Response("not found", { status: 404 });
      },
    });

    const args = [
      "bun",
      cli,
      "review",
      "--pr",
      "7",
      "--repo",
      repo,
      "--provider",
      "fake",
      "--format",
      "json",
      "--no-history",
      "--post",
      "--out",
      join(repo, "report.md"),
    ];
    const env = {
      ...process.env,
      GITHUB_API_URL: `http://localhost:${server.port}`,
      GITHUB_TOKEN: "test",
    };

    const run = async () => {
      const proc = Bun.spawn(args, { cwd: root, env, stdout: "pipe", stderr: "pipe" });
      const [stdout, stderr] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      return { code: await proc.exited, stdout, stderr };
    };

    try {
      const first = await run();
      const second = await run();

      expect(first.code, first.stderr).toBe(0);
      expect(JSON.parse(first.stdout).posted.action).toBe("created");
      expect(second.code, second.stderr).toBe(0);
      expect(JSON.parse(second.stdout).posted.action).toBe("updated");
      expect(comments).toHaveLength(1);
      expect(comments[0]?.body).toContain("GreenGate");
    } finally {
      server.stop(true);
    }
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
