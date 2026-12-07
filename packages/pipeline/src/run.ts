import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import {
  checkEvidence,
  decideVerdict,
  type Finding,
  type GateResult,
  indexDiff,
  type Provider,
  redactSecrets,
  SEVERITY_WEIGHT,
  type Severity,
  type Usage,
  type VerdictResult,
} from "@greengate/core";
import { buildContextPack, type ContextPack } from "./context";
import { runGates } from "./gates";
import type { Lens } from "./lens";
import { refuteFindings } from "./refute";
import { ProviderRunError, runReview } from "./review";
import type { Pipeline } from "./schema";

export interface LensRun {
  bot: string;
  provider: string;
  model: string;
  findings: number;
  usage?: Usage;
  error?: string;
}

export interface EvidenceStats {
  validated: number;
  downgraded: number;
  discarded: number;
  trimmed: number;
}

export interface PipelineRunInput {
  pipeline: Pipeline;
  patch: string;
  cwd: string;
  task?: string;
  providerFor: (id: string) => Provider | undefined;
  /** Playbooks already in memory, used by the built-in pipeline. */
  playbooks?: Readonly<Record<string, string>>;
  budgetOverride?: number;
  signal?: AbortSignal;
}

export interface PipelineRun {
  verdict: VerdictResult;
  findings: Finding[];
  lensRuns: LensRun[];
  usage: Usage;
  pack: ContextPack;
  evidence: EvidenceStats;
  gates: GateResult[];
  inconclusive: string[];
}

function inside(root: string, path: string): boolean {
  return path === root || path.startsWith(`${root}${sep}`);
}

function readPlaybook(
  cwd: string,
  name: string,
  path: string,
  overrides?: Readonly<Record<string, string>>,
): string {
  const virtual = overrides?.[name];
  if (virtual) return virtual;
  const full = resolve(cwd, path);
  if (!inside(resolve(cwd), full)) throw new Error(`playbook outside repository: ${path}`);
  if (!existsSync(full)) throw new Error(`playbook not found: ${path}`);
  return readFileSync(full, "utf8");
}

function rulesText(pack: ContextPack): string {
  return pack.rules.map((rule) => `### ${rule.path}\n\n${rule.content}`).join("\n\n");
}

function sumUsage(usages: readonly (Usage | undefined)[]): Usage {
  const total: Usage = { uncachedInput: 0, cachedInput: 0, cacheCreation: 0, output: 0 };
  let cost: number | undefined;
  for (const usage of usages) {
    if (!usage) continue;
    total.uncachedInput += usage.uncachedInput;
    total.cachedInput += usage.cachedInput;
    total.cacheCreation += usage.cacheCreation;
    total.output += usage.output;
    if (usage.costUsd !== undefined) cost = (cost ?? 0) + usage.costUsd;
  }
  if (cost !== undefined) total.costUsd = cost;
  return total;
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index] as T, index);
    }
  });
  await Promise.all(workers);
  return results;
}

function rank(finding: Finding): number {
  return SEVERITY_WEIGHT[finding.severity] * 100 + finding.confidence;
}

function assignIds(findings: readonly Finding[]): Finding[] {
  return [...findings]
    .sort((a, b) => rank(b) - rank(a))
    .map((finding, index) => ({ ...finding, id: `F-${String(index + 1).padStart(3, "0")}` }));
}

/**
 * Runs panel, refute and evidence validation, then lets code decide the verdict.
 * A failing lens, a failed refutation or an exceeded budget makes the run inconclusive.
 */
export async function runPipeline(input: PipelineRunInput): Promise<PipelineRun> {
  const { pipeline } = input;
  const pack = buildContextPack(input.patch, input.cwd, pipeline.context ?? {});
  const task = input.task ? redactSecrets(input.task) : undefined;
  const lensRuns: LensRun[] = [];
  const inconclusive: string[] = [];
  const fallbackBudget = {
    maxUsd: input.budgetOverride ?? pipeline.budget?.maxUsd ?? 1,
    maxMinutes: pipeline.budget?.maxMinutes ?? 10,
    maxSteps: 1,
  };
  const runLimit = fallbackBudget.maxUsd;

  if (pack.limitExceeded) {
    inconclusive.push(`context pack: ${pack.limitExceeded}`);
    return {
      verdict: decideVerdict({ findings: [], inconclusiveReasons: inconclusive }),
      findings: [],
      lensRuns,
      usage: sumUsage([]),
      pack,
      evidence: { validated: 0, downgraded: 0, discarded: 0, trimmed: 0 },
      gates: [],
      inconclusive,
    };
  }

  const gateRun = await runGates(pipeline.gates, input.cwd);
  const panel = pipeline.pipeline.find((phase) => phase.type === "panel");
  const refute = pipeline.pipeline.find((phase) => phase.type === "refute");
  if (!panel) inconclusive.push("pipeline has no panel phase");

  const results = panel
    ? await mapLimit(
        panel.bots,
        panel.concurrency ?? 3,
        async (botName): Promise<{ run: LensRun; findings: Finding[] }> => {
          const bot = pipeline.bots[botName];
          if (!bot) {
            const error = `bot not found: ${botName}`;
            return {
              run: { bot: botName, provider: "?", model: "?", findings: 0, error },
              findings: [],
            };
          }
          const provider = input.providerFor(bot.provider);
          const model = bot.model ?? "";
          if (!provider) {
            const error = `provider not found: ${bot.provider}`;
            return {
              run: { bot: botName, provider: bot.provider, model, findings: 0, error },
              findings: [],
            };
          }

          try {
            const playbook = readPlaybook(input.cwd, botName, bot.playbook, input.playbooks);
            const lens: Lens = { id: botName, playbook };
            const budget = {
              ...fallbackBudget,
              ...bot.budget,
              maxUsd: Math.min(bot.budget?.maxUsd ?? runLimit, runLimit),
            };
            const reviewed = await runReview({
              provider,
              lens,
              patch: pack.diff,
              model,
              cwd: input.cwd,
              budget,
              rules: rulesText(pack),
              files: pack.files,
              task,
              signals: gateRun.signals,
              signal: input.signal,
            });
            return {
              run: {
                bot: botName,
                provider: provider.id,
                model: model || "provider default",
                findings: reviewed.findings.length,
                usage: reviewed.usage,
              },
              findings: reviewed.findings,
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return {
              run: {
                bot: botName,
                provider: provider.id,
                model: model || "provider default",
                findings: 0,
                error: message,
              },
              findings: [],
            };
          }
        },
      )
    : [];

  const collected: Finding[] = [];
  for (const result of results) {
    lensRuns.push(result.run);
    if (result.run.error) inconclusive.push(`lens ${result.run.bot}: ${result.run.error}`);
    collected.push(...result.findings);
  }

  const unique = new Map<string, Finding>();
  for (const finding of collected) {
    const key = `${finding.file}:${finding.line}:${finding.title.trim().toLowerCase()}`;
    const previous = unique.get(key);
    if (!previous || rank(finding) > rank(previous)) unique.set(key, finding);
  }
  let findings = assignIds([...unique.values()]);

  const panelUsage = sumUsage(lensRuns.map((run) => run.usage));
  if ((panelUsage.costUsd ?? 0) > runLimit) {
    inconclusive.push(
      `budget exceeded: $${(panelUsage.costUsd ?? 0).toFixed(4)} of $${runLimit.toFixed(2)}`,
    );
  }

  let refuteUsage: Usage | undefined;
  if (
    findings.length > 0 &&
    refute &&
    !inconclusive.some((reason) => reason.startsWith("budget"))
  ) {
    const bot = pipeline.bots[refute.bot];
    const provider = bot ? input.providerFor(bot.provider) : undefined;
    if (!bot) {
      inconclusive.push(`refute: bot not found: ${refute.bot}`);
    } else if (!provider) {
      inconclusive.push(`refute: provider not found: ${bot.provider}`);
    } else {
      try {
        const playbook = readPlaybook(input.cwd, refute.bot, bot.playbook, input.playbooks);
        const budget = {
          ...fallbackBudget,
          ...bot.budget,
          maxUsd: Math.min(bot.budget?.maxUsd ?? runLimit, runLimit),
        };
        const refuted = await refuteFindings({
          botName: refute.bot,
          playbook,
          provider,
          pack,
          findings,
          model: bot.model ?? "",
          cwd: input.cwd,
          budget,
          task,
          signals: gateRun.signals,
          signal: input.signal,
        });
        findings = refuted.findings;
        refuteUsage = refuted.usage;
      } catch (error) {
        const message = error instanceof ProviderRunError ? error.message : String(error);
        inconclusive.push(`refutation did not run: ${message}`);
      }
    }
  }

  const index = indexDiff(pack.diff);
  const evidence: EvidenceStats = { validated: 0, downgraded: 0, discarded: 0, trimmed: 0 };
  findings = findings.map((finding) => {
    if (finding.status === "refuted") return finding;
    const check = checkEvidence(finding, index);
    if (check.ok) {
      evidence.validated += 1;
      return finding;
    }
    if (finding.status === "confirmed") evidence.downgraded += 1;
    return {
      ...finding,
      status: "unconfirmed" as const,
      refutation: [finding.refutation, `evidence: ${check.reason}`].filter(Boolean).join("; "),
    };
  });

  const maxFindings = pipeline.policy?.maxFindings;
  if (maxFindings && findings.length > maxFindings) {
    const confirmed = findings.filter((finding) => finding.status === "confirmed");
    const rest = findings
      .filter((finding) => finding.status !== "confirmed")
      .sort((a, b) => rank(b) - rank(a));
    const keep = new Set([
      ...confirmed,
      ...rest.slice(0, Math.max(0, maxFindings - confirmed.length)),
    ]);
    evidence.trimmed = findings.length - keep.size;
    findings = findings.filter((finding) => keep.has(finding));
  }

  const failOn = (pipeline.policy?.failOn ?? ["critical", "important"]) as readonly Severity[];
  const usage = sumUsage([panelUsage, refuteUsage]);
  if (usage.costUsd !== undefined && usage.costUsd > runLimit) {
    inconclusive.push(`budget exceeded: $${usage.costUsd.toFixed(4)} of $${runLimit.toFixed(2)}`);
  }

  const verdict = decideVerdict({
    findings,
    failOn,
    gates: gateRun.gates,
    inconclusiveReasons: inconclusive,
  });
  return {
    verdict,
    findings,
    lensRuns,
    usage,
    pack,
    evidence,
    gates: gateRun.gates,
    inconclusive,
  };
}
