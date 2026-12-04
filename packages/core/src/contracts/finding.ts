export type Severity = "critical" | "important" | "minor";
export type FindingStatus = "confirmed" | "refuted" | "unconfirmed";
export type Side = "LEFT" | "RIGHT";

export const SEVERITIES: readonly Severity[] = ["critical", "important", "minor"];

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 3,
  important: 2,
  minor: 1,
};

export type Evidence =
  | { kind: "diff"; snippet: string }
  | { kind: "command"; command: { cmd: string; output: string; exitCode: number } }
  | { kind: "symbol"; symbol: string }
  | { kind: "test"; name: string; output: string };

export interface Finding {
  id: string;
  lens: string;
  severity: Severity;
  title: string;
  body: string;
  file: string;
  line: number;
  side: Side;
  suggestion?: string;
  evidence: Evidence;
  confidence: number;
  status: FindingStatus;
  refutation?: string;
}

/** Achados confirmados na lista de severidades bloqueantes impedem o veredito GO. */
export function isBlocking(
  finding: Finding,
  failOn: readonly Severity[] = ["critical", "important"],
): boolean {
  return finding.status === "confirmed" && failOn.includes(finding.severity);
}

/** Chave estável para deduplicar achados equivalentes entre lentes. */
export function dedupeKey(finding: Finding): string {
  const title = finding.title.trim().toLowerCase().replace(/\s+/g, " ");
  return `${finding.file}:${finding.line}:${title}`;
}
