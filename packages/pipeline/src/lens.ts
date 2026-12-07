import { FINDINGS_SCHEMA } from "@greengate/core";

export interface Lens {
  readonly id: string;
  readonly playbook: string;
}

const CORRECTNESS_PLAYBOOK = `# Correctness lens

You review the change for behavior defects: edge cases, nulls, concurrency, inconsistent
state, swallowed exceptions and race conditions.

Rules:

- Only point at what the diff shows. Do not speculate about code outside the context.
- Every finding needs file, a line on the indicated side and evidence (diff, symbol
  or command).
- Do not repeat the same problem across files. One finding per cause.
- If there is no defect, return an empty list. Silence is a valid answer.
- Do not write praise, a summary or a plan. Return only the schema JSON.`;

// M0 ships one lens; the template playbook is the same text and M1 `init` copies it.
export const LENSES = {
  correctness: { id: "correctness", playbook: CORRECTNESS_PLAYBOOK },
} as const satisfies Record<string, Lens>;

export type LensId = keyof typeof LENSES;

export interface PromptInput {
  lens: Lens;
  diff: string;
  rules?: string;
}

export function buildReviewPrompt(input: PromptInput): string {
  const parts = [input.lens.playbook, `## Diff\n\n\`\`\`diff\n${input.diff}\`\`\``];
  if (input.rules?.trim()) parts.push(`## Repository rules\n\n${input.rules.trim()}`);
  parts.push(`## Output schema\n\n\`\`\`json\n${JSON.stringify(FINDINGS_SCHEMA, null, 2)}\n\`\`\``);
  parts.push("Return only JSON that matches the output schema.");
  return parts.join("\n\n");
}
