import {
  type Evidence,
  type Finding,
  SEVERITIES,
  type Severity,
  type Side,
} from "./contracts/finding";

/**
 * JSON Schema handed to providers. Kept in code so the adapter, the prompt and the
 * parser share one contract instead of three drifting copies. Uses only the keywords
 * accepted by OpenAI structured outputs: no minLength/minimum/const, every property
 * listed in `required`, and `anyOf` instead of `oneOf`.
 */
export const FINDINGS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["findings"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "severity",
          "title",
          "body",
          "file",
          "line",
          "side",
          "suggestion",
          "evidence",
          "confidence",
        ],
        properties: {
          severity: { enum: ["critical", "important", "minor"] },
          title: { type: "string" },
          body: { type: "string" },
          file: { type: "string" },
          line: { type: "integer" },
          side: { enum: ["LEFT", "RIGHT"] },
          suggestion: { type: ["string", "null"] },
          evidence: {
            anyOf: [
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "snippet"],
                properties: { kind: { enum: ["diff"] }, snippet: { type: "string" } },
              },
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "command"],
                properties: {
                  kind: { enum: ["command"] },
                  command: {
                    type: "object",
                    additionalProperties: false,
                    required: ["cmd", "output", "exitCode"],
                    properties: {
                      cmd: { type: "string" },
                      output: { type: "string" },
                      exitCode: { type: "integer" },
                    },
                  },
                },
              },
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "symbol"],
                properties: { kind: { enum: ["symbol"] }, symbol: { type: "string" } },
              },
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "name", "output"],
                properties: {
                  kind: { enum: ["test"] },
                  name: { type: "string" },
                  output: { type: "string" },
                },
              },
            ],
          },
          confidence: { type: "number" },
        },
      },
    },
  },
} as const;

export class FindingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FindingsError";
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new FindingsError(`${field} must be a non-empty string`);
  }
  return value;
}

function severity(value: unknown, field: string): Severity {
  if (!SEVERITIES.includes(value as Severity)) {
    throw new FindingsError(`${field} must be one of ${SEVERITIES.join(", ")}`);
  }
  return value as Severity;
}

function evidence(value: unknown, field: string): Evidence {
  const raw = record(value);
  if (!raw) throw new FindingsError(`${field} must be an object`);

  switch (raw.kind) {
    case "diff":
      return { kind: "diff", snippet: text(raw.snippet, `${field}.snippet`) };
    case "symbol":
      return { kind: "symbol", symbol: text(raw.symbol, `${field}.symbol`) };
    case "test":
      return {
        kind: "test",
        name: text(raw.name, `${field}.name`),
        output: text(raw.output, `${field}.output`),
      };
    case "command": {
      const command = record(raw.command);
      if (!command) throw new FindingsError(`${field}.command must be an object`);
      if (
        typeof command.cmd !== "string" ||
        typeof command.output !== "string" ||
        !Number.isInteger(command.exitCode)
      ) {
        throw new FindingsError(`${field}.command needs cmd, output and an integer exitCode`);
      }
      return {
        kind: "command",
        command: { cmd: command.cmd, output: command.output, exitCode: command.exitCode as number },
      };
    }
    default:
      throw new FindingsError(`${field}.kind must be diff, command, symbol or test`);
  }
}

function toFinding(value: unknown, lens: string, index: number): Finding {
  const field = `findings[${index}]`;
  const raw = record(value);
  if (!raw) throw new FindingsError(`${field} must be an object`);

  const line = raw.line;
  if (!Number.isInteger(line) || (line as number) < 1) {
    throw new FindingsError(`${field}.line must be a positive integer`);
  }
  if (raw.side !== "LEFT" && raw.side !== "RIGHT") {
    throw new FindingsError(`${field}.side must be LEFT or RIGHT`);
  }
  const confidence = raw.confidence;
  if (typeof confidence !== "number" || confidence < 0 || confidence > 1) {
    throw new FindingsError(`${field}.confidence must be a number between 0 and 1`);
  }

  const finding: Finding = {
    id: `${lens}-${String(index + 1).padStart(3, "0")}`,
    lens,
    severity: severity(raw.severity, `${field}.severity`),
    title: text(raw.title, `${field}.title`),
    body: text(raw.body, `${field}.body`),
    file: text(raw.file, `${field}.file`),
    line: line as number,
    side: raw.side as Side,
    evidence: evidence(raw.evidence, `${field}.evidence`),
    confidence,
    // Refutation arrives in M1; until then nothing may block a verdict.
    status: "unconfirmed",
  };
  if (typeof raw.suggestion === "string") finding.suggestion = raw.suggestion;
  return finding;
}

function stripFences(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced?.[1] ?? raw).trim();
}

/** Parses the provider answer into findings, failing loudly on any contract violation. */
export function parseFindings(raw: string, lens: string): Finding[] {
  const body = stripFences(raw);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new FindingsError("provider answer is not JSON");
    }
    try {
      data = JSON.parse(body.slice(start, end + 1));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new FindingsError(`provider answer is not JSON: ${detail}`);
    }
  }

  const parsed = record(data);
  if (!parsed || !Array.isArray(parsed.findings)) {
    throw new FindingsError("provider answer needs a findings array");
  }
  return parsed.findings.map((finding, index) => toFinding(finding, lens, index));
}
