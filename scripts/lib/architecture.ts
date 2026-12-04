export interface SourceFile {
  path: string;
  content: string;
}

export interface Violation {
  path: string;
  specifier: string;
  reason: string;
}

const ALIASES = new Set([
  "@greengate/core",
  "@greengate/pipeline",
  "@greengate/providers",
  "@greengate/cli",
]);

const ALLOWED: Record<string, ReadonlySet<string>> = {
  core: new Set(),
  pipeline: new Set(["@greengate/core"]),
  providers: new Set(["@greengate/core"]),
  cli: new Set(["@greengate/core", "@greengate/pipeline", "@greengate/providers"]),
};

const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;

function specifiers(content: string): string[] {
  const found: string[] = [];
  for (const match of content.matchAll(SPECIFIER)) {
    const specifier = match[1];
    if (specifier) found.push(specifier);
  }
  return found;
}

/**
 * O core não depende de ninguém. Pipeline e providers dependem do core. A CLI
 * depende dos três. Ninguém importa caminho interno de outro pacote.
 */
export function checkArchitecture(files: readonly SourceFile[]): Violation[] {
  const violations: Violation[] = [];

  for (const file of files) {
    if (!file.path.startsWith("packages/")) continue;
    if (file.path.includes("/test/") || file.path.endsWith(".test.ts")) continue;

    const packageName = file.path.split("/")[1];
    if (!packageName) continue;
    const allowed = ALLOWED[packageName];
    if (!allowed) continue;

    for (const specifier of specifiers(file.content)) {
      if (specifier.includes("/src/") || specifier.startsWith("packages/")) {
        violations.push({
          path: file.path,
          specifier,
          reason: "importa caminho interno de outro pacote",
        });
        continue;
      }

      if (ALIASES.has(specifier) && !allowed.has(specifier)) {
        violations.push({
          path: file.path,
          specifier,
          reason: `o pacote ${packageName} não pode importar ${specifier}`,
        });
      }
    }
  }

  return violations;
}
