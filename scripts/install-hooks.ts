import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

if (!existsSync(resolve(root, ".git"))) {
  process.exit(0);
}

const configured = Bun.spawnSync(["git", "config", "core.hooksPath", ".githooks"], {
  cwd: root,
  stdout: "pipe",
  stderr: "pipe",
});

if (configured.exitCode !== 0) {
  console.error(configured.stderr.toString().trim() || "git config core.hooksPath failed");
  process.exit(1);
}

for (const hook of ["pre-commit", "commit-msg", "pre-push"]) {
  const path = resolve(root, ".githooks", hook);
  if (existsSync(path)) chmodSync(path, 0o755);
}

console.log("hooks: .githooks installed");
