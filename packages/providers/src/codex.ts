import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Provider, ProviderEvent, RunRequest, Usage } from "@greengate/core";
import { detectBinary } from "./detect";
import { runProcess } from "./process";

interface CodexUsage {
  input_tokens?: number;
  cached_input_tokens?: number;
  cache_write_input_tokens?: number;
  output_tokens?: number;
}

export interface CodexAnswer {
  text: string;
  usage?: Usage;
  error?: string;
}

function usage(raw: CodexUsage): Usage {
  const cached = raw.cached_input_tokens ?? 0;
  return {
    uncachedInput: Math.max(0, (raw.input_tokens ?? 0) - cached),
    cachedInput: cached,
    cacheCreation: raw.cache_write_input_tokens ?? 0,
    output: raw.output_tokens ?? 0,
  };
}

/** Parses the JSONL stream of `codex exec --json`; exported for fixture tests. */
export function parseCodexJsonl(stdout: string): CodexAnswer {
  let text = "";
  let total: Usage | undefined;
  let error: string | undefined;

  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const item = event.item as Record<string, unknown> | undefined;
    if (item?.type === "agent_message" && typeof item.text === "string") text = item.text;

    if (event.type === "turn.completed" && typeof event.usage === "object" && event.usage) {
      total = usage(event.usage as CodexUsage);
    }

    if (event.type === "error" || event.type === "turn.failed") {
      const detail = (event.error as Record<string, unknown> | undefined)?.message;
      error = typeof detail === "string" ? detail : JSON.stringify(event);
    }
  }

  return { text, usage: total, error };
}

export const codexProvider: Provider = {
  id: "codex",
  capabilities: new Set(["tools", "json"]),
  async detect() {
    return detectBinary("codex");
  },
  async *run(request: RunRequest): AsyncIterable<ProviderEvent> {
    let schemaDir: string | undefined;
    try {
      const args = ["exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only"];
      if (request.model) args.push("--model", request.model);
      if (request.outputSchema) {
        schemaDir = mkdtempSync(join(tmpdir(), "greengate-"));
        const schemaPath = join(schemaDir, "schema.json");
        writeFileSync(schemaPath, JSON.stringify(request.outputSchema));
        args.push("--output-schema", schemaPath);
      }
      args.push("-");

      let result: Awaited<ReturnType<typeof runProcess>>;
      try {
        result = await runProcess({
          bin: "codex",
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

      const answer = parseCodexJsonl(result.stdout);
      if (answer.usage) yield { type: "usage", usage: answer.usage };

      if (result.code !== 0 || answer.error) {
        yield {
          type: "error",
          code: "PROVIDER_FAILED",
          message: answer.error ?? (result.stderr.trim() || `codex exited with ${result.code}`),
        };
        return;
      }

      yield { type: "done", text: answer.text };
    } finally {
      if (schemaDir) rmSync(schemaDir, { recursive: true, force: true });
    }
  },
};
