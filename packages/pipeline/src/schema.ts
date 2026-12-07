import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const BudgetSchema = z
  .object({
    maxUsd: z.number().nonnegative(),
    maxMinutes: z.number().positive(),
    maxSteps: z.number().int().positive().optional(),
  })
  .strict();

export const ContextSchema = z
  .object({
    maxDiffLines: z.number().int().positive().optional(),
    maxFileLines: z.number().int().positive().optional(),
    contextLines: z.number().int().nonnegative().optional(),
    ignore: z.array(z.string()).optional(),
  })
  .strict();

export const PolicySchema = z
  .object({
    failOn: z
      .array(z.enum(["critical", "important", "minor"]))
      .min(1)
      .optional(),
    maxFindings: z.number().int().positive().optional(),
    requireEvidence: z.boolean().optional(),
  })
  .strict();

export const BotSchema = z
  .object({
    playbook: z.string().min(1),
    provider: z.string().min(1),
    model: z.string().min(1).optional(),
    budget: BudgetSchema.optional(),
  })
  .strict();

const PanelPhaseSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("panel"),
    bots: z.array(z.string().min(1)).min(1),
    concurrency: z.number().int().positive().optional(),
    next: z.string().min(1).optional(),
  })
  .strict();

const RefutePhaseSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("refute"),
    bot: z.string().min(1),
    next: z.string().min(1).optional(),
  })
  .strict();

export const PhaseSchema = z.discriminatedUnion("type", [PanelPhaseSchema, RefutePhaseSchema]);

export const PipelineSchema = z
  .object({
    version: z.literal(1),
    name: z.string().min(1),
    providers: z
      .object({
        default: z.string().min(1),
      })
      .strict()
      .optional(),
    bots: z
      .record(z.string(), BotSchema)
      .refine((bots) => Object.keys(bots).length > 0, { message: "at least one bot" }),
    pipeline: z.array(PhaseSchema).min(1),
    gates: z.record(z.string(), z.string()).optional(),
    policy: PolicySchema.optional(),
    budget: BudgetSchema.optional(),
    context: ContextSchema.optional(),
  })
  .strict();

export type Pipeline = z.infer<typeof PipelineSchema>;
export type Phase = z.infer<typeof PhaseSchema>;

export class PipelineConfigError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid pipeline:\n- ${issues.join("\n- ")}`);
    this.name = "PipelineConfigError";
    this.issues = issues;
  }
}

function validateReferences(pipeline: Pipeline): string[] {
  const issues: string[] = [];
  const bots = new Set(Object.keys(pipeline.bots));
  const phases = new Set<string>();

  for (const phase of pipeline.pipeline) {
    if (phases.has(phase.id)) issues.push(`duplicate phase: ${phase.id}`);
    phases.add(phase.id);

    if (phase.type === "panel") {
      for (const bot of phase.bots) {
        if (!bots.has(bot)) issues.push(`phase ${phase.id}: bot ${bot} does not exist`);
      }
    } else if (!bots.has(phase.bot)) {
      issues.push(`phase ${phase.id}: bot ${phase.bot} does not exist`);
    }
  }

  for (const phase of pipeline.pipeline) {
    if (phase.next && !phases.has(phase.next)) {
      issues.push(`phase ${phase.id}: next phase ${phase.next} does not exist`);
    }
  }

  return issues;
}

export function parsePipeline(source: string): Pipeline {
  let raw: unknown;
  try {
    raw = parseYaml(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new PipelineConfigError([`invalid YAML: ${message}`]);
  }

  const parsed = PipelineSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`,
    );
    throw new PipelineConfigError(issues);
  }

  const issues = validateReferences(parsed.data);
  if (issues.length > 0) throw new PipelineConfigError(issues);
  return parsed.data;
}
