import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { indexDiff, redactSecrets } from "@greengate/core";
import type { PackFile } from "./lens";

export type FileStatus = "added" | "modified" | "deleted" | "renamed";

export interface ContextOptions {
  maxDiffLines?: number;
  maxFileLines?: number;
  ignore?: readonly string[];
}

export interface PackRule {
  path: string;
  content: string;
}

export interface ContextPack {
  diff: string;
  files: PackFile[];
  rules: PackRule[];
  ignored: string[];
  stats: { files: number; diffLines: number; chars: number };
  limitExceeded?: string;
}

const DEFAULT_IGNORE = [
  "**/node_modules/**",
  "**/dist/**",
  "**/build/**",
  "**/vendor/**",
  "**/.git/**",
  "**/*.lock",
  "**/bun.lockb",
  "**/package-lock.json",
  "**/pnpm-lock.yaml",
  "**/yarn.lock",
  "**/Cargo.lock",
  "**/poetry.lock",
  "**/Gemfile.lock",
];

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".pdf",
  ".zip",
  ".gz",
  ".tar",
  ".jar",
  ".class",
  ".wasm",
  ".woff",
  ".woff2",
  ".ttf",
  ".mp3",
  ".mp4",
  ".xls",
  ".xlsx",
  ".doc",
  ".docx",
]);

const RULE_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "CONTRIBUTING.md",
  ".editorconfig",
  "biome.json",
  ".eslintrc",
  ".eslintrc.json",
  ".eslintrc.js",
  "eslint.config.js",
  ".prettierrc",
  ".prettierrc.json",
  "tsconfig.json",
  "ruff.toml",
  ".golangci.yml",
];

const MAX_FILE_BYTES = 200_000;
const MAX_RULE_BYTES = 20_000;

function matches(path: string, pattern: string): boolean {
  return new Bun.Glob(pattern).match(path);
}

function isIgnored(path: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => matches(path, pattern));
}

function statuses(patch: string): Map<string, FileStatus> {
  const result = new Map<string, FileStatus>();
  let current: string | undefined;

  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const match = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
      current = match?.[2];
      if (current) result.set(current, "modified");
      continue;
    }
    if (!current) continue;
    if (line.startsWith("new file mode")) result.set(current, "added");
    else if (line.startsWith("deleted file mode")) result.set(current, "deleted");
    else if (line.startsWith("rename from")) result.set(current, "renamed");
  }

  return result;
}

function inside(root: string, path: string): boolean {
  return path === root || path.startsWith(`${root}${sep}`);
}

function readRule(cwd: string, path: string): PackRule | undefined {
  const full = resolve(cwd, path);
  if (!inside(cwd, full) || !existsSync(full)) return undefined;
  try {
    if (lstatSync(full).isSymbolicLink() || !statSync(full).isFile()) return undefined;
    const content = readFileSync(full, "utf8");
    return {
      path,
      content:
        content.length > MAX_RULE_BYTES
          ? `${redactSecrets(content.slice(0, MAX_RULE_BYTES))}\n[truncated]`
          : redactSecrets(content),
    };
  } catch {
    return undefined;
  }
}

/**
 * Assembles the only input a reviewer sees: diff, touched files under the size limit,
 * repository rules and the ignored list. A patch never reads a file outside the repo.
 */
export function buildContextPack(
  patch: string,
  cwd: string,
  options: ContextOptions = {},
): ContextPack {
  const root = resolve(cwd);
  const diff = redactSecrets(patch);
  const diffLines = diff.split("\n").length;
  const maxDiffLines = options.maxDiffLines ?? 2000;
  const maxFileLines = options.maxFileLines ?? 800;
  const ignore = [...DEFAULT_IGNORE, ...(options.ignore ?? [])];
  const touched = [...indexDiff(diff).files.keys()];
  const fileStatus = statuses(diff);
  const files: PackFile[] = [];
  const ignored: string[] = [];

  for (const path of touched) {
    const status = fileStatus.get(path) ?? "modified";
    if (status === "deleted") continue;
    if (isIgnored(path, ignore) || BINARY_EXTENSIONS.has(extname(path).toLowerCase())) {
      ignored.push(path);
      continue;
    }

    const full = resolve(root, path);
    if (!inside(root, full)) {
      ignored.push(`${path} (outside repository)`);
      continue;
    }

    let truncated = false;
    let content: string;
    try {
      if (!existsSync(full) || lstatSync(full).isSymbolicLink() || !statSync(full).isFile()) {
        ignored.push(path);
        continue;
      }
      const size = statSync(full).size;
      content = readFileSync(full, "utf8");
      const lines = content.split("\n");
      if (size > MAX_FILE_BYTES || lines.length > maxFileLines) {
        truncated = true;
        content = lines.slice(0, maxFileLines).join("\n");
      }
    } catch {
      ignored.push(path);
      continue;
    }

    files.push({ path, content: redactSecrets(content), truncated });
  }

  const rules = RULE_FILES.map((path) => readRule(root, path)).filter(
    (rule): rule is PackRule => rule !== undefined,
  );

  const pack: ContextPack = {
    diff,
    files,
    rules,
    ignored,
    stats: { files: touched.length, diffLines, chars: diff.length },
  };

  if (diffLines > maxDiffLines) {
    pack.limitExceeded = `diff has ${diffLines} lines, limit is ${maxDiffLines}`;
  }
  return pack;
}
