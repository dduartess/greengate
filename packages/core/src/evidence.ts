import type { Finding } from "./contracts/finding";
import type { DiffIndex } from "./diff";

export interface EvidenceCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Checks that the finding points to a place that exists in the diff and carries evidence.
 * Refuted findings need no location because they do not affect the verdict.
 */
export function checkEvidence(finding: Finding, index: DiffIndex): EvidenceCheck {
  if (finding.status === "refuted") return { ok: true };

  const file = index.files.get(finding.file);
  if (!file) return { ok: false, reason: `file not in diff: ${finding.file}` };

  const lines = finding.side === "RIGHT" ? file.right : file.left;
  if (!lines.has(finding.line)) {
    return { ok: false, reason: `line ${finding.line} is not in the diff (${finding.side})` };
  }

  switch (finding.evidence.kind) {
    case "diff":
      if (!finding.evidence.snippet.trim()) {
        return { ok: false, reason: "empty diff evidence" };
      }
      break;
    case "command":
      if (!finding.evidence.command.cmd.trim() || !finding.evidence.command.output.trim()) {
        return { ok: false, reason: "incomplete command evidence" };
      }
      break;
    case "symbol":
      if (!finding.evidence.symbol.trim()) {
        return { ok: false, reason: "empty symbol evidence" };
      }
      break;
    case "test":
      if (!finding.evidence.name.trim() || !finding.evidence.output.trim()) {
        return { ok: false, reason: "incomplete test evidence" };
      }
      break;
  }

  return { ok: true };
}
