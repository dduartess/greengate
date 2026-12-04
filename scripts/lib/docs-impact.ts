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
 * Exige documentação atualizada quando há mudança de código.
 *
 * A dispensa existe para mudanças sem impacto documental e precisa ser declarada com
 * `Docs-Impact: none` na mensagem do commit ou no corpo da PR, nunca por omissão.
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
      reason: "sem mudança de código",
    };
  }

  if (docFiles.length > 0) {
    return {
      ok: true,
      codeFiles,
      docFiles,
      waived: false,
      reason: "documentação atualizada",
    };
  }

  if (waived) {
    return {
      ok: true,
      codeFiles,
      docFiles,
      waived: true,
      reason: "dispensa declarada com Docs-Impact: none",
    };
  }

  return {
    ok: false,
    codeFiles,
    docFiles,
    waived: false,
    reason: "mudança de código sem documentação",
  };
}
