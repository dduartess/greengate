import { type Finding, isBlocking, type Severity } from "./contracts/finding";

export type Verdict = "GO" | "NO-GO" | "INCONCLUSIVE";

export interface GateResult {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface VerdictInput {
  findings: readonly Finding[];
  gates?: readonly GateResult[];
  failOn?: readonly Severity[];
  inconclusiveReasons?: readonly string[];
}

export interface VerdictResult {
  verdict: Verdict;
  blocking: readonly Finding[];
  reasons: readonly string[];
}

/**
 * O veredito é calculado por código, nunca escrito pelo modelo.
 *
 * Ordem: inconclusivo, gate vermelho, achado bloqueante, GO.
 */
export function decideVerdict(input: VerdictInput): VerdictResult {
  const failOn = input.failOn ?? ["critical", "important"];
  const blocking = input.findings.filter((finding) => isBlocking(finding, failOn));
  const inconclusive = [...(input.inconclusiveReasons ?? [])];
  const failedGates = (input.gates ?? []).filter((gate) => !gate.ok);

  if (inconclusive.length > 0) {
    return { verdict: "INCONCLUSIVE", blocking, reasons: inconclusive };
  }

  if (failedGates.length > 0) {
    return {
      verdict: "NO-GO",
      blocking,
      reasons: failedGates.map(
        (gate) => `gate ${gate.name} falhou${gate.detail ? `: ${gate.detail}` : ""}`,
      ),
    };
  }

  if (blocking.length > 0) {
    return {
      verdict: "NO-GO",
      blocking,
      reasons: blocking.map(
        (finding) =>
          `${finding.id} ${finding.severity} ${finding.file}:${finding.line} ${finding.title}`,
      ),
    };
  }

  return { verdict: "GO", blocking: [], reasons: [] };
}
