import { cleanRuns, defaultDbPath, getRun, listRuns } from "@greengate/pipeline";
import { Command } from "commander";

const runs = new Command("runs").description("Local run history");

runs
  .command("list")
  .description("Lists recent runs")
  .option("--limit <n>", "number of runs", "20")
  .action((options: { limit: string }) => {
    const records = listRuns(Number(options.limit));
    if (records.length === 0) {
      console.log("no runs");
      return;
    }
    for (const record of records) {
      const cost = record.costUsd === undefined ? "n/a" : `$${record.costUsd.toFixed(4)}`;
      console.log(
        `${record.id}  ${record.createdAt}  ${record.verdict.padEnd(12)}  ${record.pipeline}  ${record.findings} findings  ${cost}`,
      );
    }
  });

runs
  .command("show <id>")
  .description("Shows one run")
  .action((id: string) => {
    const record = getRun(id);
    if (!record) {
      console.error(`run not found: ${id}`);
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify(record, null, 2));
  });

runs
  .command("clean")
  .description("Deletes runs older than the retention window")
  .option("--older-than <days>", "retention in days", "30")
  .action((options: { olderThan: string }) => {
    const days = Number(options.olderThan);
    if (!Number.isFinite(days) || days <= 0) {
      console.error("--older-than must be a positive number of days.");
      process.exitCode = 1;
      return;
    }
    console.log(`removed ${cleanRuns(days)} runs from ${defaultDbPath()}`);
  });

export const runsCommand = runs;
