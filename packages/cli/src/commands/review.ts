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
      throw new Error(result.stderr.trim() || "git diff falhou");
    }
    return result.stdout;
  }

  throw new Error("informe --diff ou --base/--head");
}

export const reviewCommand = new Command("review")
  .description("Revisa um diff ou uma PR")
  .option("--diff <file>", "patch unificado já pronto")
  .option("--base <ref>", "ref base")
  .option("--head <ref>", "ref head", "HEAD")
  .option("--pr <number>", "número da PR (entra no M2)")
  .option("--dry-run", "monta o resumo sem chamar provedor")
  .option("--format <format>", "terminal ou json", "terminal")
  .action((options: ReviewOptions) => {
    if (options.pr) {
      console.error("--pr entra no M2. Use --diff ou --base/--head.");
      process.exitCode = 1;
      return;
    }

    if (!options.dryRun) {
      console.error("A execução de provedor entra no M0. Use --dry-run.");
      process.exitCode = 1;
      return;
    }

    if (options.format !== "terminal" && options.format !== "json") {
      console.error("--format aceita terminal ou json.");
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
    console.log(`  arquivos: ${fileList.length}`);
    console.log(`  linhas: +${summary.additions} -${summary.deletions}`);
    console.log(`  tokens estimados do diff: ${estimatedTokens}`);
    for (const file of fileList) console.log(`  ${file}`);
  });
