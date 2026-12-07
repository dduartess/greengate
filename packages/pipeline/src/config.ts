import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Pipeline, parsePipeline } from "./schema";

export const PIPELINE_FILE = ".greengate.yml";

export function loadPipelineFile(path: string): Pipeline {
  const full = resolve(path);
  if (!existsSync(full)) throw new Error(`pipeline not found: ${path}`);
  try {
    return parsePipeline(readFileSync(full, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${path}: ${message}`);
  }
}

export function loadRepositoryPipeline(cwd: string): Pipeline | undefined {
  const path = resolve(cwd, PIPELINE_FILE);
  return existsSync(path) ? loadPipelineFile(path) : undefined;
}

/** Single-lens pipeline used when the repository has no `.greengate.yml` yet. */
export function builtinPipeline(provider: string, model?: string): Pipeline {
  const bot = { playbook: "builtin", provider, ...(model ? { model } : {}) };
  const pipeline: Pipeline = {
    version: 1,
    name: "builtin-review",
    bots: { correctness: bot, refuter: { ...bot } },
    pipeline: [
      { id: "panel", type: "panel", bots: ["correctness"], concurrency: 1 },
      { id: "refute", type: "refute", bot: "refuter" },
    ],
    policy: { failOn: ["critical", "important"], requireEvidence: true },
    budget: { maxUsd: 1, maxMinutes: 10 },
    context: { maxDiffLines: 2000, maxFileLines: 800 },
  };
  return pipeline;
}
