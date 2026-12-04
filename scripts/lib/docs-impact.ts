export interface DocsEvaluation {
  ok: boolean;
  codeFiles: readonly string[];
  docFiles: readonly string[];
  waived: boolean;
  reason: string;
}

const CODE_PATTERNS: readonly RegExp[] = [
  /^packages\/[^/]+\/src\//,
  /^apps\/[^/]+\/src\//,
  /^templates\//,
  /^scripts\//,
  /^\.github\/workflows\//,
];

const ROOT_CODE = new Set(["package.json", "tsconfig.json", "biome.json", "commitlint.config.mjs"]);

const DOC_PATTERNS: readonly RegExp[] = [
  /^docs\/.*\.md$/,
  /^README\.md$/,
  /^CONTRIBUTING\.md$/,
  /^SECURITY\.md$/,
  /^CODE_OF_CONDUCT\.md$/,
];

export function isCodeFile(path: string): boolean {
  if (path.endsWith(".md")) return false;
  if (path.endsWith(".test.ts") || path.includes("/test/fixtures/")) return false;
  if (ROOT_CODE.has(path)) return true;
  return CODE_PATTERNS.some((pattern) => pattern.test(path));
}

export function isDocFile(path: string): boolean {
  return DOC_PATTERNS.some((pattern) => pattern.test(path));
}

/**
 * Requires updated documentation whenever code changes.
 *
 * The waiver exists for changes with no documentation impact and must be declared with
 * `Docs-Impact: none` in the commit message or PR body, never by omission.
 */
export function evaluateDocs(
  files: readonly string[],
  messages: readonly string[] = [],
): DocsEvaluation {
  const codeFiles = files.filter(isCodeFile);
  const docFiles = files.filter(isDocFile);
  const waived = messages.some((message) => /Docs-Impact:\s*none/i.test(message));

  if (codeFiles.length === 0) {
    return {
      ok: true,
      codeFiles,
      docFiles,
      waived: false,
      reason: "no code change",
    };
  }

  if (docFiles.length > 0) {
    return {
      ok: true,
      codeFiles,
      docFiles,
      waived: false,
      reason: "documentation updated",
    };
  }

  if (waived) {
    return {
      ok: true,
      codeFiles,
      docFiles,
      waived: true,
      reason: "waiver declared with Docs-Impact: none",
    };
  }

  return {
    ok: false,
    codeFiles,
    docFiles,
    waived: false,
    reason: "code change without documentation",
  };
}
