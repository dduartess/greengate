import { resolve } from "node:path";
import { initProject } from "@greengate/pipeline";
import { Command } from "commander";

export const initCommand = new Command("init")
  .description("Writes .greengate.yml and the default playbooks")
  .option("--repo <path>", "repository root", ".")
  .action((options: { repo: string }) => {
    const cwd = resolve(options.repo);
    const result = initProject(cwd);
    for (const path of result.written) console.log(`created ${path}`);
    for (const path of result.skipped) console.log(`kept    ${path}`);
    console.log(`\nNext: greengate review --base <ref>`);
  });
