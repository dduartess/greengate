import type { Finding, FindingStatus, Provider, RunBudget, Usage } from "@greengate/core";
import type { ContextPack } from "./context";
import type { GateSignal } from "./gates";
import { buildContextSections } from "./lens";
import { ProviderRunError, runProviderJson } from "./review";

export const REFUTATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "status", "reason"],
        properties: {
          id: { type: "string" },
          status: { enum: ["confirmed", "refuted", "unconfirmed"] },
          reason: { type: "string" },
        },
      },
    },
  },
} as const;

export interface Refutation {
  status: FindingStatus;
  reason: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Reads a refuter answer. Unknown ids are ignored; it may only classify known findings. */
export function parseRefutations(raw: string, ids: ReadonlySet<string>): Map<string, Refutation> {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? raw).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  const candidate = start >= 0 && end > start ? body.slice(start, end + 1) : body;

  let data: unknown;
  try {
    data = JSON.parse(candidate);
  } catch {
    throw new ProviderRunError("refuter answer is not JSON");
  }

  const parsed = record(data);
  if (!parsed || !Array.isArray(parsed.results)) {
    throw new ProviderRunError("refuter answer needs a results array");
  }

  const refutations = new Map<string, Refutation>();
  for (const [index, value] of parsed.results.entries()) {
    const result = record(value);
    if (!result) throw new ProviderRunError(`results[${index}] must be an object`);
    if (typeof result.id !== "string" || !ids.has(result.id)) continue;
    if (
      result.status !== "confirmed" &&
      result.status !== "refuted" &&
      result.status !== "unconfirmed"
    ) {
      throw new ProviderRunError(
        `results[${index}].status must be confirmed, refuted or unconfirmed`,
      );
    }
    if (typeof result.reason !== "string" || result.reason.length === 0) {
      throw new ProviderRunError(`results[${index}].reason must be a non-empty string`);
    }
    refutations.set(result.id, { status: result.status, reason: result.reason });
  }
  return refutations;
}

export interface RefuteInput {
  botName: string;
  playbook: string;
  provider: Provider;
  pack: ContextPack;
  findings: readonly Finding[];
  model: string;
  cwd: string;
  budget: RunBudget;
  task?: string;
  signals?: readonly GateSignal[];
  signal?: AbortSignal;
}

export interface RefuteResult {
  findings: Finding[];
  usage?: Usage;
  text: string;
}

export async function refuteFindings(input: RefuteInput): Promise<RefuteResult> {
  const context = [
    ...buildContextSections({
      diff: input.pack.diff,
      files: input.pack.files,
      task: input.task,
      signals: input.signals,
      rules: input.pack.rules.map((rule) => `### ${rule.path}\n\n${rule.content}`).join("\n\n"),
    }),
    `## Findings\n\n\`\`\`json\n${JSON.stringify(
      input.findings.map((finding) => ({
        id: finding.id,
        lens: finding.lens,
        severity: finding.severity,
        title: finding.title,
        body: finding.body,
        file: finding.file,
        line: finding.line,
        side: finding.side,
        evidence: finding.evidence,
      })),
      null,
      2,
    )}\n\`\`\``,
    `## Output schema\n\n\`\`\`json\n${JSON.stringify(REFUTATION_SCHEMA, null, 2)}\n\`\`\``,
    "Return only JSON that matches the output schema.",
  ].join("\n\n");

  const result = await runProviderJson({
    provider: input.provider,
    system: input.playbook,
    context,
    model: input.model,
    cwd: input.cwd,
    budget: input.budget,
    outputSchema: REFUTATION_SCHEMA,
    signal: input.signal,
  });

  const refutations = parseRefutations(
    result.text,
    new Set(input.findings.map((finding) => finding.id)),
  );
  const findings = input.findings.map((finding) => {
    const refutation = refutations.get(finding.id);
    if (!refutation) {
      return {
        ...finding,
        status: "unconfirmed" as const,
        refutation: "refuter did not classify this finding",
      };
    }
    return { ...finding, status: refutation.status, refutation: refutation.reason };
  });

  return { findings, usage: result.usage, text: result.text };
}
