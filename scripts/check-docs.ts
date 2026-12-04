import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { evaluateDocs } from "./lib/docs-impact";

const root = resolve(import.meta.dir, "..");
const { values } = parseArgs({
  options: {
    base: { type: "string" },
    head: { type: "string" },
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

function changedFiles(): string[] {
  const raw = values.staged
    ? git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
    : git([
        "diff",
        "--name-only",
        "-z",
        `${values.base ?? "origin/main"}...${values.head ?? "HEAD"}`,
      ]);
  return raw.split("\0").filter(Boolean);
}

function messages(): string[] {
  const collected: string[] = [];
  if (process.env.PR_BODY) collected.push(process.env.PR_BODY);
  if (process.env.GREEN_GATE_DOCS_IMPACT) {
    collected.push(`Docs-Impact: ${process.env.GREEN_GATE_DOCS_IMPACT}`);
  }
  if (!values.staged) {
    const range = `${values.base ?? "origin/main"}..${values.head ?? "HEAD"}`;
    collected.push(git(["log", "--format=%B", range]));
  }
  return collected;
}

if (!values.staged) {
  const base = values.base ?? "origin/main";
  const check = Bun.spawnSync(["git", "rev-parse", "--verify", base], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (check.exitCode !== 0) {
    console.log(`docs: base ${base} não existe; checagem pulada`);
    process.exit(0);
  }
}

let files: string[];
try {
  files = changedFiles();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const result = evaluateDocs(files, messages());

if (!result.ok) {
  console.error("docs: mudança de código sem documentação.");
  console.error("Arquivos de código:");
  for (const file of result.codeFiles) console.error(`  ${file}`);
  console.error("Atualize docs/, README, CONTRIBUTING ou SECURITY no mesmo commit/PR.");
  console.error("Para mudança sem impacto documental, declare `Docs-Impact: none` na mensagem/PR.");
  process.exit(1);
}

console.log(`docs: ok (${result.reason})`);
