import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PIPELINE_FILE } from "./config";
import { CORRECTNESS_PLAYBOOK, REFUTER_PLAYBOOK, SPEC_PLAYBOOK, STANDARDS_PLAYBOOK } from "./lens";

export const PLAYBOOKS: Readonly<Record<string, string>> = {
  correctness: CORRECTNESS_PLAYBOOK,
  standards: STANDARDS_PLAYBOOK,
  spec: SPEC_PLAYBOOK,
  refuter: REFUTER_PLAYBOOK,
};

const DEFAULT_PIPELINE = `version: 1
name: review-only

providers:
  default: codex

bots:
  correctness:
    playbook: .greengate/prompts/correctness.md
    provider: codex
    budget: { maxUsd: 0.4, maxMinutes: 6 }
  standards:
    playbook: .greengate/prompts/standards.md
    provider: codex
    budget: { maxUsd: 0.3, maxMinutes: 6 }
  spec:
    playbook: .greengate/prompts/spec.md
    provider: codex
    budget: { maxUsd: 0.2, maxMinutes: 6 }
  refuter:
    playbook: .greengate/prompts/refuter.md
    provider: codex
    budget: { maxUsd: 0.1, maxMinutes: 4 }

pipeline:
  - id: review
    type: panel
    bots: [correctness, standards, spec]
    concurrency: 3
    next: refute
  - id: refute
    type: refute
    bot: refuter

policy:
  failOn: [critical, important]
  maxFindings: 25
  requireEvidence: true

budget:
  maxUsd: 1.0
  maxMinutes: 15

context:
  maxDiffLines: 2000
  maxFileLines: 800
  ignore:
    - "**/node_modules/**"
    - "**/dist/**"
    - "**/*.lock"
`;

export interface InitResult {
  written: string[];
  skipped: string[];
}

/** Writes the pipeline and playbooks, never overwriting local edits. */
export function initProject(cwd: string): InitResult {
  const root = resolve(cwd);
  const written: string[] = [];
  const skipped: string[] = [];
  const files: [string, string][] = [
    [PIPELINE_FILE, DEFAULT_PIPELINE],
    ...Object.entries(PLAYBOOKS).map(([name, text]): [string, string] => [
      join(".greengate", "prompts", `${name}.md`),
      text,
    ]),
  ];

  for (const [path, content] of files) {
    const full = resolve(root, path);
    if (existsSync(full)) {
      skipped.push(path);
      continue;
    }
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    written.push(path);
  }

  return { written, skipped };
}
