import {
  FINDINGS_SCHEMA,
  type Finding,
  type Provider,
  parseFindings,
  type RunBudget,
  type Usage,
} from "@greengate/core";
import type { GateSignal } from "./gates";
import { buildReviewPrompt, type Lens, type PackFile } from "./lens";

export interface ReviewInput {
  provider: Provider;
  lens: Lens;
  patch: string;
  model: string;
  cwd: string;
  budget: RunBudget;
  rules?: string;
  files?: readonly PackFile[];
  task?: string;
  signals?: readonly GateSignal[];
  signal?: AbortSignal;
}

export interface ReviewResult {
  findings: Finding[];
  usage?: Usage;
  text: string;
}

export interface ProviderJsonInput {
  provider: Provider;
  system: string;
  context: string;
  model: string;
  cwd: string;
  budget: RunBudget;
  outputSchema: unknown;
  signal?: AbortSignal;
}

export interface ProviderJsonResult {
  data: unknown;
  text: string;
  usage?: Usage;
}

export class ProviderRunError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderRunError";
  }
}

/** Runs one provider call and returns its final JSON answer. */
export async function runProviderJson(input: ProviderJsonInput): Promise<ProviderJsonResult> {
  let text = "";
  let usage: Usage | undefined;

  for await (const event of input.provider.run({
    model: input.model,
    system: input.system,
    context: input.context,
    cwd: input.cwd,
    budget: input.budget,
    outputSchema: input.outputSchema,
    signal: input.signal,
  })) {
    switch (event.type) {
      case "text":
        text += event.text;
        break;
      case "usage":
        usage = event.usage;
        break;
      case "done":
        if (event.text) text = event.text;
        break;
      case "error":
        throw new ProviderRunError(`${input.provider.id}: ${event.code}: ${event.message}`);
    }
  }

  if (usage?.costUsd !== undefined && usage.costUsd > input.budget.maxUsd) {
    throw new ProviderRunError(
      `budget exceeded: spent $${usage.costUsd.toFixed(4)} of $${input.budget.maxUsd.toFixed(2)}`,
    );
  }

  return { data: parseJson(text), text, usage };
}

function parseJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        throw new ProviderRunError("provider answer is not JSON");
      }
    }
    throw new ProviderRunError("provider answer is not JSON");
  }
}

/** Runs the one lens and returns validated findings. Text streaming is intentionally flat. */
export async function runReview(input: ReviewInput): Promise<ReviewResult> {
  const context = buildReviewPrompt({
    lens: input.lens,
    diff: input.patch,
    rules: input.rules,
    files: input.files,
    task: input.task,
    signals: input.signals,
  });

  const result = await runProviderJson({
    provider: input.provider,
    system: input.lens.playbook,
    context,
    model: input.model,
    cwd: input.cwd,
    budget: input.budget,
    outputSchema: FINDINGS_SCHEMA,
    signal: input.signal,
  });

  return {
    findings: parseFindings(result.text, input.lens.id),
    usage: result.usage,
    text: result.text,
  };
}
