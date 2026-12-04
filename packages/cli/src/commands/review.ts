import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { indexDiff, summarizePatch } from "@greengate/core";
import { Command } from "commander";

export interface ReviewOptions {
  diff?: string;
  base?: string;
  head?: string;
  pr?: string;
  dryRun?: boolean;
  format?: string;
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

export const reviewCommand = new Command("review")
  .description("Reviews a diff or a PR")
  .option("--diff <file>", "unified patch already available")
  .option("--base <ref>", "base ref")
  .option("--head <ref>", "head ref", "HEAD")
  .option("--pr <number>", "PR number (arrives in M2)")
  .option("--dry-run", "builds the summary without calling a provider")
  .option("--format <format>", "terminal or json", "terminal")
  .action((options: ReviewOptions) => {
    if (options.pr) {
      console.error("--pr arrives in M2. Use --diff or --base/--head.");
      process.exitCode = 1;
      return;
    }

    if (!options.dryRun) {
      console.error("Provider execution arrives in M0. Use --dry-run.");
      process.exitCode = 1;
      return;
    }

    if (options.format !== "terminal" && options.format !== "json") {
      console.error("--format accepts terminal or json.");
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

    if (options.format === "json") {
      console.log(
        JSON.stringify(
          {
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
  });
