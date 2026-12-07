import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { indexDiff, summarizePatch } from "@greengate/core";
import type { Pipeline } from "@greengate/pipeline";
import {
  buildContextPack,
  builtinPipeline,
  loadPipelineFile,
  loadRepositoryPipeline,
  PLAYBOOKS,
  renderMarkdown,
  renderTerminal,
  reportJson,
  runPipeline,
  saveRun,
  writeReport,
} from "@greengate/pipeline";
import { findProvider, providers } from "@greengate/providers";
import { Command } from "commander";
import {
  fetchPullRequest,
  githubToken,
  type PullRequest,
  postReview,
  type Remote,
  remoteFromGit,
} from "../github";

export interface ReviewOptions {
  repo?: string;
  pipeline?: string;
  diff?: string;
  base?: string;
  head?: string;
  pr?: string;
  dryRun?: boolean;
  format?: string;
  provider?: string;
  model?: string;
  budget?: string;
  out?: string;
  task?: string;
  noHistory?: boolean;
  post?: boolean;
}

export function collectPatch(options: ReviewOptions, cwd = "."): string {
  if (options.diff) return readFileSync(resolve(cwd, options.diff), "utf8");

  if (options.base) {
    const head = options.head ?? "HEAD";
    const result = spawnSync("git", ["diff", `${options.base}...${head}`], {
      cwd,
      encoding: "utf8",
    });
    if (result.status !== 0) {
      throw new Error(result.stderr.trim() || "git diff failed");
    }
    return result.stdout;
  }

  throw new Error("provide --diff or --base/--head");
}

async function resolveProvider(id?: string) {
  if (id) {
    const provider = findProvider(id);
    if (!provider) throw new Error(`unknown provider: ${id}`);
    return provider;
  }
  for (const provider of providers) {
    if (provider.id === "fake") continue;
    if ((await provider.detect()).installed) return provider;
  }
  throw new Error("no provider found: install codex or claude, or pass --provider fake");
}

function force(overrides: { provider?: string; model?: string }, pipeline: Pipeline): Pipeline {
  if (!overrides.provider && !overrides.model) return pipeline;
  const bots = Object.fromEntries(
    Object.entries(pipeline.bots).map(([name, bot]) => [
      name,
      {
        ...bot,
        ...(overrides.provider ? { provider: overrides.provider } : {}),
        ...(overrides.model ? { model: overrides.model } : {}),
      },
    ]),
  );
  return { ...pipeline, bots };
}

function headSha(cwd: string): string {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "unknown";
}

function reportPathFor(
  cwd: string,
  out: string | undefined,
  run: Parameters<typeof renderMarkdown>[0],
  meta: Parameters<typeof renderMarkdown>[1],
): string | undefined {
  if (!out) return writeReport(cwd, run, meta);
  const full = resolve(cwd, out);
  mkdirSync(out.endsWith(".md") ? dirname(full) : full, { recursive: true });
  const target = out.endsWith(".md") ? full : resolve(full, "report.md");
  writeFileSync(target, renderMarkdown(run, meta));
  return out.endsWith(".md") ? out : `${out}/report.md`;
}

export const reviewCommand = new Command("review")
  .description("Reviews a diff with the configured pipeline")
  .option("--repo <path>", "repository root", ".")
  .option("--pipeline <path>", "pipeline file (default: .greengate.yml)")
  .option("--diff <file>", "unified patch already available")
  .option("--base <ref>", "base ref")
  .option("--head <ref>", "head ref", "HEAD")
  .option("--pr <number>", "fetches title, body and diff from GitHub")
  .option("--post", "comments the review on the PR (needs --pr and a token)")
  .option("--dry-run", "assembles the context pack without calling a provider")
  .option("--format <format>", "terminal, markdown or json", "terminal")
  .option("--provider <id>", "forces a provider for every phase")
  .option("--model <model>", "forces a model for every bot")
  .option("--budget <usd>", "overrides the run budget")
  .option("--out <path>", "writes the report to a file or directory")
  .option("--task <text>", "task or PR description for the spec lens")
  .option("--no-history", "does not record the run in SQLite")
  .action(async (options: ReviewOptions) => {
    if (!["terminal", "markdown", "json"].includes(options.format ?? "terminal")) {
      console.error("--format accepts terminal, markdown or json.");
      process.exitCode = 1;
      return;
    }
    if (options.post && !options.pr) {
      console.error("--post needs --pr.");
      process.exitCode = 1;
      return;
    }
    if (options.post && options.dryRun) {
      console.error("--post cannot run with --dry-run.");
      process.exitCode = 1;
      return;
    }
    if (options.pr && !/^\d+$/.test(options.pr)) {
      console.error("--pr needs a number.");
      process.exitCode = 1;
      return;
    }

    const cwd = resolve(options.repo ?? ".");
    const token = githubToken();
    let remote: Remote | undefined;
    let pull: PullRequest | undefined;
    if (options.pr) {
      if (options.post && !token) {
        console.error("--post needs GITHUB_TOKEN or GH_TOKEN.");
        process.exitCode = 1;
        return;
      }
      try {
        remote = remoteFromGit(cwd);
        pull = await fetchPullRequest(remote, Number(options.pr), token);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
        return;
      }
    }

    let patch: string;
    try {
      patch = pull ? pull.diff : collectPatch(options, cwd);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
      return;
    }

    const summary = summarizePatch(patch);
    const fileList = [...indexDiff(patch).files.keys()];
    const estimatedTokens = Math.ceil(summary.chars / 4);

    if (options.dryRun) {
      const pack = buildContextPack(patch, cwd);
      if (options.format === "json") {
        console.log(
          JSON.stringify(
            {
              dryRun: true,
              files: fileList,
              additions: summary.additions,
              deletions: summary.deletions,
              lines: summary.lines,
              chars: summary.chars,
              estimatedTokens,
              ignored: pack.ignored,
              rules: pack.rules.map((rule) => rule.path),
              limitExceeded: pack.limitExceeded,
            },
            null,
            2,
          ),
        );
        return;
      }
      console.log("GreenGate review (dry-run)");
      console.log(`  files: ${fileList.length}`);
      console.log(`  lines: +${summary.additions} -${summary.deletions}`);
      console.log(`  estimated diff tokens: ${estimatedTokens}`);
      console.log(`  rules: ${pack.rules.map((rule) => rule.path).join(", ") || "none"}`);
      console.log(`  ignored: ${pack.ignored.join(", ") || "none"}`);
      for (const file of fileList) console.log(`  ${file}`);
      if (pack.limitExceeded) console.log(`  limit exceeded: ${pack.limitExceeded}`);
      return;
    }

    let budget: number | undefined;
    if (options.budget !== undefined) {
      budget = Number(options.budget);
      if (!Number.isFinite(budget) || budget <= 0) {
        console.error("--budget must be a positive number of USD.");
        process.exitCode = 1;
        return;
      }
    }

    let pipeline: Pipeline;
    let usingBuiltin = false;
    try {
      if (options.pipeline) {
        pipeline = loadPipelineFile(resolve(cwd, options.pipeline));
      } else {
        const repository = loadRepositoryPipeline(cwd);
        if (repository) {
          pipeline = repository;
        } else {
          const provider = await resolveProvider(options.provider);
          pipeline = builtinPipeline(provider.id, options.model);
          usingBuiltin = true;
        }
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
      return;
    }
    if (!usingBuiltin) {
      if (options.provider && !findProvider(options.provider)) {
        console.error(`unknown provider: ${options.provider}`);
        process.exitCode = 1;
        return;
      }
      pipeline = force(options, pipeline);
    }

    const meta = {
      pipeline: pipeline.name,
      headSha: pull?.headSha ?? headSha(cwd),
      task: options.task ?? (pull ? `${pull.title}\n\n${pull.body}` : undefined),
    };
    let run: Awaited<ReturnType<typeof runPipeline>>;
    try {
      run = await runPipeline({
        pipeline,
        patch,
        cwd,
        task: options.task,
        providerFor: (id) => findProvider(id),
        playbooks: usingBuiltin ? PLAYBOOKS : undefined,
        budgetOverride: budget,
      });
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
      return;
    }

    let reportPath: string | undefined;
    try {
      reportPath = reportPathFor(cwd, options.out, run, meta);
    } catch (error) {
      console.error(`report: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
      return;
    }

    if (!options.noHistory) {
      try {
        saveRun({
          id: `${meta.headSha.slice(0, 12)}-${Date.now()}`,
          createdAt: new Date().toISOString(),
          headSha: meta.headSha,
          pipeline: pipeline.name,
          verdict: run.verdict.verdict,
          findings: run.findings.length,
          blocking: run.verdict.blocking.length,
          costUsd: run.usage.costUsd,
          reportPath,
        });
      } catch (error) {
        console.error(`history: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    let posted: Awaited<ReturnType<typeof postReview>> | undefined;
    if (options.post && pull && remote) {
      try {
        posted = await postReview(remote, pull, renderMarkdown(run, meta), token);
      } catch (error) {
        console.error(`post: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      }
    }

    if (options.format === "json") {
      console.log(
        JSON.stringify(
          {
            ...(reportJson(run, meta, reportPath) as Record<string, unknown>),
            ...(pull ? { pullRequest: pull.number } : {}),
            ...(posted ? { posted } : {}),
          },
          null,
          2,
        ),
      );
    } else if (options.format === "markdown") {
      console.log(renderMarkdown(run, meta));
    } else {
      console.log(renderTerminal(run, meta, reportPath));
      if (posted) console.log(`  posted ${posted.action}: ${posted.url}`);
    }
  });
