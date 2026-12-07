import {
  FINDINGS_SCHEMA,
  type Finding,
  type Provider,
  parseFindings,
  type RunBudget,
  type Usage,
} from "@greengate/core";
import { buildReviewPrompt, type Lens } from "./lens";

export interface ReviewInput {
  provider: Provider;
  lens: Lens;
  patch: string;
  model: string;
  cwd: string;
  budget: RunBudget;
  rules?: string;
  signal?: AbortSignal;
}

export interface ReviewResult {
  findings: Finding[];
  usage?: Usage;
  text: string;
}

export class ProviderRunError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderRunError";
  }
}

/** Runs the one lens and returns validated findings. Text streaming is intentionally flat in M0. */
export async function runReview(input: ReviewInput): Promise<ReviewResult> {
  const context = buildReviewPrompt({ lens: input.lens, diff: input.patch, rules: input.rules });
  let text = "";
  let usage: Usage | undefined;

  for await (const event of input.provider.run({
    model: input.model,
    system: input.lens.playbook,
    context,
    cwd: input.cwd,
    budget: input.budget,
    outputSchema: FINDINGS_SCHEMA,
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

  return { findings: parseFindings(text, input.lens.id), usage, text };
}
