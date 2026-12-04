import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkArchitecture, type SourceFile } from "./lib/architecture";

const root = resolve(import.meta.dir, "..");
const glob = new Bun.Glob("packages/*/src/**/*.ts");
const files: SourceFile[] = [];

for (const path of glob.scanSync({ cwd: root })) {
  files.push({ path, content: readFileSync(resolve(root, path), "utf8") });
}

const violations = checkArchitecture(files);

if (violations.length > 0) {
  console.error("architecture: imports outside the boundary.");
  for (const violation of violations) {
    console.error(`  ${violation.path}  ${violation.specifier}  ${violation.reason}`);
  }
  process.exit(1);
}

console.log(`architecture: ok (${files.length} files)`);
