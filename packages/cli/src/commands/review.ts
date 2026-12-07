import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { type Finding, indexDiff, summarizePatch, type Usage } from "@greengate/core";
import { LENSES, runReview } from "@greengate/pipeline";
import { findProvider, providers } from "@greengate/providers";
import { Command } from "commander";

export interface ReviewOptions {
  diff?: string;
  base?: string;
  head?: string;
  pr?: string;
  dryRun?: boolean;
  format?: string;
  provider?: string;
  model?: string;
  lens?: string;
  budget?: string;
}

export function collectPatch(options: ReviewOptions): string {
  if (options.diff) return readFileSync(options.diff, "utf8");

  if (options.base) {
    const head = options.head ?? "HEAD";
    const result = spawnSync("git", ["diff", `${options.base}...${head}`], { encoding: "utf8" });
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

function renderFinding(finding: Finding): string {
  const lines = [
    `  [${finding.severity}] ${finding.file}:${finding.line} ${finding.side} ${finding.title}`,
    `    ${finding.body.replace(/\n/g, "\n    ")}`,
  ];
  if (finding.suggestion) lines.push(`    suggestion: ${finding.suggestion}`);
  return lines.join("\n");
}

function renderUsage(usage: Usage | undefined): string {
  const cost = usage?.costUsd === undefined ? "n/a" : `$${usage.costUsd.toFixed(4)}`;
  const tokens = usage
    ? `${usage.uncachedInput} in (${usage.cachedInput} cached) / ${usage.output} out`
    : "n/a";
  return `cost: ${cost} · tokens: ${tokens}`;
}

export const reviewCommand = new Command("review")
  .description("Reviews a diff or a PR")
  .option("--diff <file>", "unified patch already available")
  .option("--base <ref>", "base ref")
  .option("--head <ref>", "head ref", "HEAD")
  .option("--pr <number>", "PR number (arrives in M2)")
  .option("--dry-run", "builds the summary without calling a provider")
  .option("--format <format>", "terminal or json", "terminal")
  .option("--provider <id>", "codex, claude or fake")
  .option("--model <model>", "model override for the provider")
  .option("--lens <id>", "lens id (correctness)", "correctness")
  .option("--budget <usd>", "maximum spend in USD", "1")
  .action(async (options: ReviewOptions) => {
    if (options.pr) {
      console.error("--pr arrives in M2. Use --diff or --base/--head.");
      process.exitCode = 1;
      return;
    }

    if (options.format !== "terminal" && options.format !== "json") {
      console.error("--format accepts terminal or json.");
      process.exitCode = 1;
      return;
    }

    const lens = LENSES[options.lens as keyof typeof LENSES];
    if (!lens) {
      console.error(`unknown lens: ${options.lens}. Available: ${Object.keys(LENSES).join(", ")}.`);
      process.exitCode = 1;
      return;
    }

    let patch: string;
    try {
      patch = collectPatch(options);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
      return;
    }

    const summary = summarizePatch(patch);
    const fileList = [...indexDiff(patch).files.keys()];
    const estimatedTokens = Math.ceil(summary.chars / 4);

    if (options.dryRun) {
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
      for (const file of fileList) console.log(`  ${file}`);
      return;
    }

    const maxUsd = Number(options.budget);
    if (!Number.isFinite(maxUsd) || maxUsd <= 0) {
      console.error("--budget must be a positive number of USD.");
      process.exitCode = 1;
      return;
    }

    let provider: Awaited<ReturnType<typeof resolveProvider>>;
    let result: Awaited<ReturnType<typeof runReview>>;
    try {
      provider = await resolveProvider(options.provider);
      result = await runReview({
        provider,
        lens,
        patch,
        model: options.model ?? "",
        cwd: process.cwd(),
        budget: { maxUsd, maxMinutes: 10, maxSteps: 1 },
      });
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
      return;
    }

    const model = options.model || "provider default";
    if (options.format === "json") {
      console.log(
        JSON.stringify(
          {
            dryRun: false,
            provider: provider.id,
            model,
            lens: lens.id,
            files: fileList,
            additions: summary.additions,
            deletions: summary.deletions,
            findings: result.findings,
            usage: result.usage,
          },
          null,
          2,
        ),
      );
      return;
    }

    console.log(`GreenGate review · ${provider.id} · ${lens.id}`);
    console.log(`  ${renderUsage(result.usage)}`);
    console.log(`  findings: ${result.findings.length}`);
    for (const finding of result.findings) console.log(renderFinding(finding));
  });
