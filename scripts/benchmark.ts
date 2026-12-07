/**
 * Runs the review pipeline over the benchmark cases and reports precision, recall,
 * cost and latency. Not part of `verify`; it needs a provider CLI and a budget.
 *
 *   bun scripts/benchmark.ts --provider codex --budget 0.5
 *   bun scripts/benchmark.ts --provider fake --json
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Finding } from "@greengate/core";
import { PLAYBOOKS, parsePipeline, runPipeline } from "@greengate/pipeline";
import { findProvider } from "@greengate/providers";

interface Expectation {
  file: string;
  pattern: string;
}

interface Case {
  name: string;
  expected: Expectation[];
  dir: string;
  patch: string;
}

interface CaseResult {
  name: string;
  verdict: string;
  findings: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  costUsd?: number;
  durationMs: number;
  error?: string;
}

const root = resolve(import.meta.dir, "..");
const benchmarkDir = join(root, "benchmark", "cases");

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function loadCases(): Case[] {
  const dirs = [...new Bun.Glob("*/case.json").scanSync({ cwd: benchmarkDir })].sort();
  return dirs.map((entry) => {
    const dir = join(benchmarkDir, entry.replace("/case.json", ""));
    const meta = JSON.parse(readFileSync(join(dir, "case.json"), "utf8")) as {
      name?: string;
      expected?: Expectation[];
    };
    return {
      name: meta.name ?? entry,
      expected: meta.expected ?? [],
      dir,
      patch: readFileSync(join(dir, "patch.diff"), "utf8"),
    };
  });
}

function classify(findings: readonly Finding[], expected: readonly Expectation[]) {
  const remaining = [...expected];
  let truePositives = 0;
  let falsePositives = 0;

  for (const finding of findings) {
    const index = remaining.findIndex(
      (item) =>
        item.file === finding.file &&
        new RegExp(item.pattern, "i").test(`${finding.title} ${finding.body}`),
    );
    if (index >= 0) {
      truePositives += 1;
      remaining.splice(index, 1);
    } else {
      falsePositives += 1;
    }
  }

  return { truePositives, falsePositives, falseNegatives: remaining.length };
}

async function main() {
  const providerId = arg("provider", "fake") ?? "fake";
  const model = arg("model") ?? "";
  const budget = Number(arg("budget", "1"));
  const provider = findProvider(providerId);
  if (!provider) throw new Error(`unknown provider: ${providerId}`);

  const pipeline = parsePipeline(`version: 1
name: benchmark
bots:
  correctness: { playbook: c.md, provider: ${providerId}${model ? `, model: ${model}` : ""} }
  standards: { playbook: s.md, provider: ${providerId}${model ? `, model: ${model}` : ""} }
  spec: { playbook: p.md, provider: ${providerId}${model ? `, model: ${model}` : ""} }
  refuter: { playbook: r.md, provider: ${providerId}${model ? `, model: ${model}` : ""} }
pipeline:
  - id: panel
    type: panel
    bots: [correctness, standards, spec]
    concurrency: 3
  - id: refute
    type: refute
    bot: refuter
policy:
  failOn: [critical, important]
budget: { maxUsd: ${Number.isFinite(budget) ? budget : 1}, maxMinutes: 20 }
`);

  const results: CaseResult[] = [];
  for (const item of loadCases()) {
    const started = Date.now();
    try {
      const run = await runPipeline({
        pipeline,
        patch: item.patch,
        cwd: join(item.dir, "files"),
        providerFor: (id) => findProvider(id),
        playbooks: PLAYBOOKS,
        budgetOverride: budget,
      });
      const reviewed = run.findings.filter((finding) => finding.status !== "refuted");
      const counts = classify(reviewed, item.expected);
      results.push({
        name: item.name,
        verdict: run.verdict.verdict,
        findings: reviewed.length,
        ...counts,
        costUsd: run.usage.costUsd,
        durationMs: Date.now() - started,
      });
    } catch (error) {
      results.push({
        name: item.name,
        verdict: "ERROR",
        findings: 0,
        truePositives: 0,
        falsePositives: 0,
        falseNegatives: item.expected.length,
        durationMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const tp = results.reduce((sum, result) => sum + result.truePositives, 0);
  const fp = results.reduce((sum, result) => sum + result.falsePositives, 0);
  const fn = results.reduce((sum, result) => sum + result.falseNegatives, 0);
  const cost = results.reduce((sum, result) => sum + (result.costUsd ?? 0), 0);
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const summary = {
    provider: providerId,
    model: model || "provider default",
    cases: results,
    precision,
    recall,
    costUsd: cost,
    measuredAt: new Date().toISOString(),
  };

  const out = arg("out");
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(resolve(out), `${JSON.stringify(summary, null, 2)}\n`);
  }
  if (flag("json")) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log(`| case | verdict | findings | TP | FP | FN | cost | seconds |`);
  console.log(`| --- | --- | --- | --- | --- | --- | --- | --- |`);
  for (const result of results) {
    console.log(
      `| ${result.name} | ${result.verdict} | ${result.findings} | ${result.truePositives} | ${result.falsePositives} | ${result.falseNegatives} | ${
        result.costUsd === undefined ? "n/a" : `$${result.costUsd.toFixed(4)}`
      } | ${(result.durationMs / 1000).toFixed(1)} |`,
    );
  }
  console.log(
    `\nprecision ${(precision * 100).toFixed(1)}% · recall ${(recall * 100).toFixed(1)}% · cost ${cost.toFixed(4)} USD`,
  );
  if (results.some((result) => result.error)) {
    process.exitCode = 1;
  }
  if (!out) console.error(`tip: pass --out benchmark/results/run.json to keep the numbers`);
}

await main();
