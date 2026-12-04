import type { Finding } from "./contracts/finding";
import type { DiffIndex } from "./diff";

export interface EvidenceCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Confere se o achado aponta para um lugar que existe no diff e se carrega evidência.
 * Achado refutado não precisa de localização, porque não entra no veredito.
 */
export function checkEvidence(finding: Finding, index: DiffIndex): EvidenceCheck {
  if (finding.status === "refuted") return { ok: true };

  const file = index.files.get(finding.file);
  if (!file) return { ok: false, reason: `arquivo fora do diff: ${finding.file}` };

  const lines = finding.side === "RIGHT" ? file.right : file.left;
  if (!lines.has(finding.line)) {
    return { ok: false, reason: `linha ${finding.line} não está no diff (${finding.side})` };
  }

  switch (finding.evidence.kind) {
    case "diff":
      if (!finding.evidence.snippet.trim()) {
        return { ok: false, reason: "evidência de diff vazia" };
      }
      break;
    case "command":
      if (!finding.evidence.command.cmd.trim() || !finding.evidence.command.output.trim()) {
        return { ok: false, reason: "evidência de comando incompleta" };
      }
      break;
    case "symbol":
      if (!finding.evidence.symbol.trim()) {
        return { ok: false, reason: "evidência de símbolo vazia" };
      }
      break;
    case "test":
      if (!finding.evidence.name.trim() || !finding.evidence.output.trim()) {
        return { ok: false, reason: "evidência de teste incompleta" };
      }
      break;
  }

  return { ok: true };
}
