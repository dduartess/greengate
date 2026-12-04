export interface DiffFile {
  path: string;
  left: Set<number>;
  right: Set<number>;
}

export interface DiffIndex {
  files: Map<string, DiffFile>;
}

export interface DiffSummary {
  files: number;
  additions: number;
  deletions: number;
  lines: number;
  chars: number;
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const PREFIX = /^[ab]\//;

function cleanPath(raw: string): string {
  return (raw.split("\t")[0] ?? raw).trim().replace(PREFIX, "");
}

/**
 * Indexa linhas por lado a partir de um diff unificado.
 *
 * A linha de contexto entra nos dois lados. Um achado em linha de contexto é aceito, um
 * achado fora do diff não é.
 */
export function indexDiff(patch: string): DiffIndex {
  const files = new Map<string, DiffFile>();
  let path: string | undefined;
  let current: DiffFile | undefined;

  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      path = undefined;
      current = undefined;
      continue;
    }

    if (line.startsWith("--- ")) {
      const candidate = cleanPath(line.slice(4));
      if (candidate !== "/dev/null") path = candidate;
      continue;
    }

    if (line.startsWith("+++ ")) {
      const candidate = cleanPath(line.slice(4));
      if (candidate !== "/dev/null") path = candidate;
      if (!path) continue;
      current = files.get(path) ?? { path, left: new Set(), right: new Set() };
      files.set(path, current);
      continue;
    }

    const hunk = HUNK.exec(line);
    if (!hunk || !current) continue;

    const oldStart = Number(hunk[1]);
    const oldCount = hunk[2] === undefined ? 1 : Number(hunk[2]);
    const newStart = Number(hunk[3]);
    const newCount = hunk[4] === undefined ? 1 : Number(hunk[4]);

    for (let index = 0; index < oldCount; index += 1) current.left.add(oldStart + index);
    for (let index = 0; index < newCount; index += 1) current.right.add(newStart + index);
  }

  return { files };
}

export function summarizePatch(patch: string): DiffSummary {
  const files = indexDiff(patch).files;
  let additions = 0;
  let deletions = 0;

  for (const line of patch.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) additions += 1;
    else if (line.startsWith("-")) deletions += 1;
  }

  const lines = patch.split("\n").length;
  return { files: files.size, additions, deletions, lines, chars: patch.length };
}
