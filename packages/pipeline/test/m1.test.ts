import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Provider, ProviderEvent, RunRequest } from "@greengate/core";
import { redactSecrets } from "@greengate/core";
import { parse as parseYaml } from "yaml";
import {
  buildContextPack,
  CORRECTNESS_PLAYBOOK,
  cleanRuns,
  detectGates,
  getRun,
  initProject,
  listRuns,
  parsePipeline,
  parseRefutations,
  REFUTER_PLAYBOOK,
  renderMarkdown,
  runGates,
  runPipeline,
  saveRun,
} from "../src";

const PATCH = `diff --git a/src/example.ts b/src/example.ts
--- a/src/example.ts
+++ b/src/example.ts
@@ -1,3 +1,4 @@
 export const a = 1;
-export const b = 2;
+export const b = 3;
+export const c = 4;
 export const d = 5;
`;

const FINDING = {
  severity: "important",
  title: "Null dereference",
  body: "The new value is read before the guard.",
  file: "src/example.ts",
  line: 2,
  side: "RIGHT",
  suggestion: null,
  evidence: { kind: "diff", snippet: "export const b = 3;" },
  confidence: 0.9,
};

const YAML = `version: 1
name: test
bots:
  correctness:
    playbook: .greengate/prompts/correctness.md
    provider: fake
  refuter:
    playbook: .greengate/prompts/refuter.md
    provider: fake
pipeline:
  - id: panel
    type: panel
    bots: [correctness]
    concurrency: 1
  - id: refute
    type: refute
    bot: refuter
policy:
  failOn: [critical, important]
budget:
  maxUsd: 1
  maxMinutes: 1
`;

const PLAYBOOKS = {
  correctness: CORRECTNESS_PLAYBOOK,
  standards: CORRECTNESS_PLAYBOOK,
  spec: CORRECTNESS_PLAYBOOK,
  refuter: REFUTER_PLAYBOOK,
};

function provider(
  options: { findings?: boolean; refute?: boolean; cost?: number; fail?: "panel" | "refute" } = {},
): Provider {
  return {
    id: "fake",
    capabilities: new Set(["json"]),
    async detect() {
      return { installed: true, authenticated: true };
    },
    async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
      const refuting = request.system.includes("Refuter");
      if (options.fail === "refute" && refuting) throw new Error("refuter down");
      if (options.fail === "panel" && !refuting) throw new Error("panel down");
      if (options.cost !== undefined) {
        yield {
          type: "usage",
          usage: {
            uncachedInput: 1,
            cachedInput: 0,
            cacheCreation: 0,
            output: 1,
            costUsd: options.cost,
          },
        };
      }
      const text = refuting
        ? JSON.stringify({
            results: [
              {
                id: "F-001",
                status: options.refute === false ? "refuted" : "confirmed",
                reason: "checked",
              },
            ],
          })
        : JSON.stringify({ findings: options.findings === false ? [] : [FINDING] });
      yield { type: "done", text };
    },
  };
}

function input(patch = PATCH) {
  return {
    pipeline: parsePipeline(YAML),
    patch,
    cwd: tmpdir(),
    providerFor: () => provider(),
    playbooks: PLAYBOOKS,
  };
}

describe("context pack", () => {
  test("includes touched files and rules, lists ignored files", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-pack-"));
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "src/example.ts"), "export const a = 1;\nexport const b = 3;\n");
    writeFileSync(join(repo, "AGENTS.md"), "Use tabs.");
    writeFileSync(join(repo, "bun.lock"), "lock");

    const patch = `${PATCH}diff --git a/bun.lock b/bun.lock
--- a/bun.lock
+++ b/bun.lock
@@ -1 +1 @@
-old
+new
`;
    const pack = buildContextPack(patch, repo);
    expect(pack.files.map((file) => file.path)).toEqual(["src/example.ts"]);
    expect(pack.files[0]?.content).toContain("export const b = 3;");
    expect(pack.rules.map((rule) => rule.path)).toContain("AGENTS.md");
    expect(pack.ignored).toContain("bun.lock");
  });

  test("never reads a file outside the repository", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-pack-"));
    const patch = `diff --git a/../secret.txt b/../secret.txt
--- a/../secret.txt
+++ b/../secret.txt
@@ -1 +1 @@
-a
+b
`;
    const pack = buildContextPack(patch, repo);
    expect(pack.ignored[0]).toContain("outside repository");
  });

  test("marks a diff over the limit", () => {
    const pack = buildContextPack(PATCH, tmpdir(), { maxDiffLines: 2 });
    expect(pack.limitExceeded).toContain("limit is 2");
  });

  test("redacts credentials in the diff and in touched files", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-redact-"));
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "src/example.ts"), "API_KEY=supersecret123\n");
    const patch = `diff --git a/src/example.ts b/src/example.ts
--- a/src/example.ts
+++ b/src/example.ts
@@ -1 +1,2 @@
 API_KEY=supersecret123
+const token = "${["sk-", "abcdefghijklmnopqrstuvwx"].join("")}";
`;
    const pack = buildContextPack(patch, repo);
    expect(pack.diff).not.toContain("supersecret123");
    expect(pack.diff).not.toContain(["sk-", "abcdefghijklmnopqrstuvwx"].join(""));
    expect(pack.files[0]?.content).not.toContain("supersecret123");
    expect(redactSecrets("API_KEY=supersecret123")).toContain("[REDACTED]");
  });
});

describe("gates", () => {
  test("records pass, failure and timeout", async () => {
    const result = await runGates(
      { ok: "echo hello", bad: "exit 3", slow: "sleep 5" },
      tmpdir(),
      150,
    );
    expect(result.gates.map((gate) => gate.ok)).toEqual([true, false, false]);
    expect(result.signals[0]?.output).toContain("hello");
    expect(result.gates[2]?.detail).toContain("timed out");
  });

  test("a failed gate returns NO-GO without findings", async () => {
    const run = await runPipeline({
      ...input(),
      pipeline: { ...parsePipeline(YAML), gates: { tests: "exit 2" } },
      providerFor: () => provider({ findings: false }),
    });
    expect(run.verdict.verdict).toBe("NO-GO");
    expect(run.verdict.reasons.join(" ")).toContain("gate tests failed");
  });

  test("gate output reaches the lens prompt", async () => {
    let context = "";
    const capturing: Provider = {
      ...provider({ findings: false }),
      async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
        context = request.context;
        yield* provider({ findings: false }).run(request);
      },
    };
    await runPipeline({
      ...input(),
      pipeline: { ...parsePipeline(YAML), gates: { tests: "echo hello-signal" } },
      providerFor: () => capturing,
    });
    expect(context).toContain("## Test signals");
    expect(context).toContain("hello-signal");
  });
});

describe("refutation parser", () => {
  test("ignores ids that were not sent", () => {
    const ids = new Set(["F-001"]);
    const parsed = parseRefutations(
      JSON.stringify({
        results: [
          { id: "F-001", status: "refuted", reason: "already guarded" },
          { id: "F-999", status: "confirmed", reason: "invented" },
        ],
      }),
      ids,
    );
    expect(parsed.size).toBe(1);
    expect(parsed.get("F-001")?.status).toBe("refuted");
  });
});

describe("pipeline run", () => {
  test("confirms a finding and returns NO-GO", async () => {
    const run = await runPipeline(input());
    expect(run.verdict.verdict).toBe("NO-GO");
    expect(run.findings).toHaveLength(1);
    expect(run.findings[0]?.status).toBe("confirmed");
    expect(run.evidence.validated).toBe(1);
    expect(run.lensRuns).toHaveLength(1);
  });

  test("a clean diff returns GO", async () => {
    const run = await runPipeline({
      ...input(),
      providerFor: () => provider({ findings: false }),
    });
    expect(run.verdict.verdict).toBe("GO");
    expect(run.findings).toEqual([]);
  });

  test("downgrades a finding whose evidence does not match the diff", async () => {
    const bad = { ...FINDING, line: 99 };
    const custom: Provider = {
      ...provider(),
      async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
        if (request.system.includes("Refuter")) {
          yield* provider().run(request);
          return;
        }
        yield { type: "done", text: JSON.stringify({ findings: [bad] }) };
      },
    };
    const run = await runPipeline({ ...input(), providerFor: () => custom });
    expect(run.verdict.verdict).toBe("GO");
    expect(run.evidence.downgraded).toBe(1);
    expect(run.findings[0]?.status).toBe("unconfirmed");
  });

  test("a failed lens makes the run INCONCLUSIVE", async () => {
    const run = await runPipeline({
      ...input(),
      providerFor: () => provider({ fail: "panel" }),
    });
    expect(run.verdict.verdict).toBe("INCONCLUSIVE");
  });

  test("runs the three configured lenses and dedupes their findings", async () => {
    const pipeline = parsePipeline(`version: 1
name: panel
bots:
  correctness: { playbook: c.md, provider: fake }
  standards: { playbook: s.md, provider: fake }
  spec: { playbook: p.md, provider: fake }
  refuter: { playbook: r.md, provider: fake }
pipeline:
  - id: panel
    type: panel
    bots: [correctness, standards, spec]
    concurrency: 3
  - id: refute
    type: refute
    bot: refuter
budget: { maxUsd: 1, maxMinutes: 1 }
`);
    const run = await runPipeline({ ...input(), pipeline });
    expect(run.lensRuns.map((lens) => lens.bot).sort()).toEqual([
      "correctness",
      "spec",
      "standards",
    ]);
    expect(run.findings).toHaveLength(1);
    expect(run.findings[0]?.status).toBe("confirmed");
    expect(run.verdict.verdict).toBe("NO-GO");
  });

  test("a failed refutation makes the run INCONCLUSIVE", async () => {
    const run = await runPipeline({
      ...input(),
      providerFor: () => provider({ fail: "refute" }),
    });
    expect(run.verdict.verdict).toBe("INCONCLUSIVE");
    expect(run.inconclusive.join(" ")).toContain("refutation did not run");
  });

  test("an exceeded budget makes the run INCONCLUSIVE", async () => {
    const run = await runPipeline({
      ...input(),
      providerFor: () => provider({ cost: 2 }),
    });
    expect(run.verdict.verdict).toBe("INCONCLUSIVE");
  });

  test("an oversized context pack is INCONCLUSIVE without calling a provider", async () => {
    let called = false;
    const run = await runPipeline({
      ...input(),
      pipeline: { ...parsePipeline(YAML), context: { maxDiffLines: 2 } },
      providerFor: () => {
        called = true;
        return provider();
      },
    });
    expect(run.verdict.verdict).toBe("INCONCLUSIVE");
    expect(called).toBe(false);
  });
});

describe("report", () => {
  test("markdown carries the verdict and the finding", async () => {
    const run = await runPipeline(input());
    const markdown = renderMarkdown(run, { pipeline: "test", headSha: "abc" });
    expect(markdown).toContain("**NO-GO**");
    expect(markdown).toContain("F-001");
    expect(markdown).toContain("Null dereference");
  });
});

describe("init", () => {
  test("writes the pipeline and playbooks once", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-init-"));
    const first = initProject(repo);
    const second = initProject(repo);
    expect(first.written).toContain(".greengate.yml");
    expect(first.written).toContain(".greengate/prompts/refuter.md");
    expect(second.written).toEqual([]);
    expect(second.skipped).toHaveLength(first.written.length);
    expect(() => parsePipeline(readFileSync(join(repo, ".greengate.yml"), "utf8"))).not.toThrow();
  });

  test("detects package scripts as gates", () => {
    const repo = mkdtempSync(join(tmpdir(), "greengate-init-"));
    writeFileSync(
      join(repo, "package.json"),
      JSON.stringify({ scripts: { test: "bun test", lint: "biome lint ." } }),
    );
    writeFileSync(join(repo, "bun.lock"), "");
    expect(detectGates(repo)).toEqual({
      install: "bun install --frozen-lockfile",
      test: "bun run test",
      lint: "bun run lint",
    });

    initProject(repo);
    const pipeline = parsePipeline(readFileSync(join(repo, ".greengate.yml"), "utf8"));
    expect(pipeline.gates?.install).toBe("bun install --frozen-lockfile");
    expect(pipeline.gates?.test).toBe("bun run test");
  });
});

describe("templates", () => {
  test("both template pipelines parse", () => {
    const root = join(import.meta.dir, "../../..");
    for (const name of ["review-only", "review-strict"]) {
      const source = readFileSync(join(root, "templates", name, ".greengate.yml"), "utf8");
      expect(parsePipeline(source).name).toBe(name);
    }
  });

  test("the composite action is valid YAML", () => {
    const root = join(import.meta.dir, "../../..");
    const action = parseYaml(readFileSync(join(root, "action.yml"), "utf8")) as {
      runs?: { using?: string };
      inputs?: Record<string, unknown>;
    };
    expect(action.runs?.using).toBe("composite");
    expect(action.inputs?.post).toBeDefined();
  });
});

describe("history", () => {
  test("saves, lists and links a rerun", () => {
    const db = join(mkdtempSync(join(tmpdir(), "greengate-db-")), "runs.db");
    const record = {
      id: "run-1",
      createdAt: new Date().toISOString(),
      headSha: "abc",
      pipeline: "test",
      verdict: "GO",
      findings: 0,
      blocking: 0,
    };
    saveRun(record, db);
    const rerun = saveRun({ ...record, id: "run-2" }, db);
    expect(rerun.previousId).toBe("run-1");
    expect(listRuns(10, db)).toHaveLength(2);
    expect(getRun("run-2", db)?.verdict).toBe("GO");
    expect(cleanRuns(0, db)).toBe(2);
  });
});
