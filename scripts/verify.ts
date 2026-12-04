import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

const steps: readonly { name: string; args: string[] }[] = [
  { name: "architecture", args: ["bun", "scripts/check-architecture.ts"] },
  { name: "secrets", args: ["bun", "scripts/check-secrets.ts", "--all"] },
  { name: "docs", args: ["bun", "scripts/check-docs.ts"] },
  { name: "lint", args: ["bun", "run", "lint"] },
  { name: "format", args: ["bun", "run", "format:check"] },
  { name: "typecheck", args: ["bun", "run", "typecheck"] },
  { name: "test", args: ["bun", "run", "test"] },
  { name: "build", args: ["bun", "run", "build"] },
];

for (const step of steps) {
  console.log(`\nverify: ${step.name}`);
  const result = Bun.spawnSync(step.args, {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    console.error(`verify: ${step.name} failed`);
    process.exit(result.exitCode ?? 1);
  }
}

console.log("\nverify: ok");
