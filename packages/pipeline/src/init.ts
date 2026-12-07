import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PIPELINE_FILE } from "./config";
import { CORRECTNESS_PLAYBOOK, REFUTER_PLAYBOOK, SPEC_PLAYBOOK, STANDARDS_PLAYBOOK } from "./lens";

export const PLAYBOOKS: Readonly<Record<string, string>> = {
  correctness: CORRECTNESS_PLAYBOOK,
  standards: STANDARDS_PLAYBOOK,
  spec: SPEC_PLAYBOOK,
  refuter: REFUTER_PLAYBOOK,
};

/** Gates the repository already declares; no command is invented. */
export function detectGates(cwd: string): Record<string, string> {
  const root = resolve(cwd);
  const packagePath = join(root, "package.json");
  if (!existsSync(packagePath)) return {};

  let scripts: Record<string, unknown> = {};
  try {
    const pkg = JSON.parse(readFileSync(packagePath, "utf8")) as {
      scripts?: Record<string, unknown>;
    };
    scripts = pkg.scripts ?? {};
  } catch {
    return {};
  }

  const manager = existsSync(join(root, "bun.lock"))
    ? "bun"
    : existsSync(join(root, "pnpm-lock.yaml"))
      ? "pnpm"
      : existsSync(join(root, "yarn.lock"))
        ? "yarn"
        : existsSync(join(root, "package-lock.json"))
          ? "npm"
          : undefined;
  if (!manager) return {};

  const gates: Record<string, string> = {
    install:
      manager === "bun"
        ? "bun install --frozen-lockfile"
        : manager === "pnpm"
          ? "pnpm install --frozen-lockfile"
          : manager === "yarn"
            ? "yarn install --immutable"
            : "npm ci",
  };
  for (const name of ["test", "lint", "typecheck"]) {
    if (typeof scripts[name] === "string") {
      gates[name] = manager === "npm" ? `npm run ${name}` : `${manager} run ${name}`;
    }
  }
  return gates;
}

function defaultPipeline(gates: Record<string, string>): string {
  const gateEntries = Object.entries(gates)
    .map(([name, command]) => `  ${name}: ${command}`)
    .join("\n");
  return `version: 1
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
${gateEntries ? `\ngates:\n${gateEntries}\n` : ""}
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
}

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
    [PIPELINE_FILE, defaultPipeline(detectGates(root))],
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
