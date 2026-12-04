import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { scanText } from "./lib/secrets";

const root = resolve(import.meta.dir, "..");
const { values } = parseArgs({
  options: {
    all: { type: "boolean" },
    staged: { type: "boolean" },
  },
});

function git(args: string[]): string {
  const result = Bun.spawnSync(["git", ...args], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    throw new Error(result.stderr.toString().trim() || `git ${args.join(" ")} falhou`);
  }
  return result.stdout.toString();
}

const raw = values.staged
  ? git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
  : git(["ls-files", "-z"]);
const files = raw.split("\0").filter(Boolean);

const findings = [];
for (const file of files) {
  let text: string;
  try {
    text = readFileSync(resolve(root, file), "utf8");
  } catch {
    continue;
  }
  if (text.includes("\0")) continue;
  findings.push(...scanText(file, text));
}

if (findings.length > 0) {
  console.error("secrets: possíveis segredos encontrados.");
  for (const finding of findings) {
    console.error(`  ${finding.path}:${finding.line}  ${finding.rule}  ${finding.preview}`);
  }
  process.exit(1);
}

console.log(`secrets: ok (${files.length} arquivos)`);
