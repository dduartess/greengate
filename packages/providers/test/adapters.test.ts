import { describe, expect, test } from "bun:test";
import { parseClaudeJson } from "../src/claude";
import { parseCodexJsonl } from "../src/codex";

describe("codex adapter", () => {
  test("reads the last agent message and usage", () => {
    const stdout = [
      '{"type":"thread.started","thread_id":"t1"}',
      '{"type":"item.completed","item":{"type":"reasoning","text":"thinking"}}',
      '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"findings\\":[]}"}}',
      '{"type":"turn.completed","usage":{"input_tokens":100,"cached_input_tokens":40,"cache_write_input_tokens":3,"output_tokens":10}}',
    ].join("\n");

    const answer = parseCodexJsonl(stdout);
    expect(answer.text).toBe('{"findings":[]}');
    expect(answer.usage).toEqual({
      uncachedInput: 60,
      cachedInput: 40,
      cacheCreation: 3,
      output: 10,
    });
    expect(answer.error).toBeUndefined();
  });

  test("reports a failed turn", () => {
    const stdout = '{"type":"turn.failed","error":{"message":"rate limited"}}';
    expect(parseCodexJsonl(stdout).error).toBe("rate limited");
  });

  test("ignores non-JSON noise", () => {
    expect(parseCodexJsonl("not json\n")).toEqual({ text: "", usage: undefined, error: undefined });
  });
});

describe("claude adapter", () => {
  test("reads result, cost and cache usage", () => {
    const stdout = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      result: '{"findings":[]}',
      total_cost_usd: 0.031,
      usage: {
        input_tokens: 20,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 5,
        output_tokens: 30,
      },
    });

    const answer = parseClaudeJson(stdout);
    expect(answer.text).toBe('{"findings":[]}');
    expect(answer.usage).toEqual({
      uncachedInput: 20,
      cachedInput: 100,
      cacheCreation: 5,
      output: 30,
      costUsd: 0.031,
    });
  });

  test("prefers structured output when present", () => {
    const answer = parseClaudeJson(
      JSON.stringify({ subtype: "success", structured_output: { findings: [] } }),
    );
    expect(JSON.parse(answer.text)).toEqual({ findings: [] });
  });

  test("reports an error result", () => {
    const answer = parseClaudeJson(JSON.stringify({ subtype: "error", result: "no auth" }));
    expect(answer.error).toBe("no auth");
  });
});
