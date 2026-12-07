import type { Provider, ProviderEvent, RunRequest, Usage } from "@greengate/core";
import { detectBinary } from "./detect";
import { runProcess } from "./process";

interface ClaudeUsage {
  input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  output_tokens?: number;
}

export interface ClaudeAnswer {
  text: string;
  usage?: Usage;
  error?: string;
}

function usage(raw: ClaudeUsage, costUsd: number | undefined): Usage {
  return {
    uncachedInput: raw.input_tokens ?? 0,
    cachedInput: raw.cache_read_input_tokens ?? 0,
    cacheCreation: raw.cache_creation_input_tokens ?? 0,
    output: raw.output_tokens ?? 0,
    ...(costUsd === undefined ? {} : { costUsd }),
  };
}

/** Parses the single JSON object of `claude -p --output-format json`; exported for fixture tests. */
export function parseClaudeJson(stdout: string): ClaudeAnswer {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(stdout.trim()) as Record<string, unknown>;
  } catch {
    return { text: "", error: "claude did not return JSON" };
  }

  const usageRaw = data.usage as ClaudeUsage | undefined;
  const costUsd = typeof data.total_cost_usd === "number" ? data.total_cost_usd : undefined;
  const structured = data.structured_output;
  const text =
    structured !== undefined
      ? JSON.stringify(structured)
      : typeof data.result === "string"
        ? data.result
        : "";

  const failed =
    data.is_error === true || (data.subtype !== undefined && data.subtype !== "success");
  return {
    text,
    usage: usageRaw ? usage(usageRaw, costUsd) : undefined,
    error: failed
      ? typeof data.result === "string"
        ? data.result
        : "claude reported an error"
      : undefined,
  };
}

export const claudeProvider: Provider = {
  id: "claude",
  capabilities: new Set(["tools", "json"]),
  async detect() {
    return detectBinary("claude");
  },
  async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
    const args = ["-p", "--output-format", "json", "--tools", ""];
    if (request.model) args.push("--model", request.model);
    if (request.outputSchema) args.push("--json-schema", JSON.stringify(request.outputSchema));

    let result: Awaited<ReturnType<typeof runProcess>>;
    try {
      result = await runProcess({
        bin: "claude",
        args,
        cwd: request.cwd,
        stdin: `${request.system}\n\n${request.context}`,
        timeoutMs: request.budget.maxMinutes * 60_000,
        signal: request.signal,
      });
    } catch (error) {
      yield {
        type: "error",
        code: "PROVIDER_FAILED",
        message: error instanceof Error ? error.message : String(error),
      };
      return;
    }

    const answer = parseClaudeJson(result.stdout);
    if (answer.usage) yield { type: "usage", usage: answer.usage };

    if (result.code !== 0 || answer.error) {
      yield {
        type: "error",
        code: "PROVIDER_FAILED",
        message: answer.error ?? (result.stderr.trim() || `claude exited with ${result.code}`),
      };
      return;
    }

    yield { type: "done", text: answer.text };
  },
};
