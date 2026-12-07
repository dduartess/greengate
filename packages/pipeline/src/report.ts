import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Usage } from "@greengate/core";
import type { PipelineRun } from "./run";

export interface ReportMeta {
  pipeline: string;
  headSha: string;
  task?: string;
}

function money(usage: Usage | undefined): string {
  return usage?.costUsd === undefined ? "n/a" : `$${usage.costUsd.toFixed(4)}`;
}

function tokens(usage: Usage | undefined): string {
  if (!usage) return "n/a";
  return `${usage.uncachedInput} in (${usage.cachedInput} cached) / ${usage.output} out`;
}

function statusCount(run: PipelineRun, status: string): number {
  return run.findings.filter((finding) => finding.status === status).length;
}

function findingLine(finding: PipelineRun["findings"][number]): string {
  return `[${finding.severity}] ${finding.file}:${finding.line} ${finding.side} ${finding.title} (${finding.status})`;
}

export function renderTerminal(run: PipelineRun, meta: ReportMeta, reportPath?: string): string {
  const lines = [`GreenGate review · ${meta.pipeline}`, `  verdict: ${run.verdict.verdict}`];
  for (const reason of run.verdict.reasons) lines.push(`    ${reason}`);
  lines.push(
    `  findings: ${run.findings.length} (confirmed ${statusCount(run, "confirmed")}, refuted ${statusCount(
      run,
      "refuted",
    )}, unconfirmed ${statusCount(run, "unconfirmed")})`,
    `  evidence: ${run.evidence.validated} validated, ${run.evidence.downgraded} downgraded, ${
      run.evidence.discarded
    } discarded, ${run.evidence.trimmed} trimmed`,
    `  cost: ${money(run.usage)} · tokens: ${tokens(run.usage)}`,
  );
  if (run.gates.length > 0) {
    const failed = run.gates.filter((gate) => !gate.ok);
    lines.push(`  gates: ${run.gates.length - failed.length} passed, ${failed.length} failed`);
    for (const gate of failed) lines.push(`    ${gate.name}: ${gate.detail ?? "failed"}`);
  }

  for (const lens of run.lensRuns) {
    lines.push(
      `  lens ${lens.bot}: ${lens.findings} findings · ${money(lens.usage)}${
        lens.error ? ` · failed: ${lens.error}` : ""
      }`,
    );
  }
  for (const reason of run.inconclusive) lines.push(`  inconclusive: ${reason}`);
  for (const finding of run.findings) {
    lines.push("", `  ${findingLine(finding)}`, `    ${finding.body.replace(/\n/g, "\n    ")}`);
    if (finding.suggestion) lines.push(`    suggestion: ${finding.suggestion}`);
    if (finding.refutation) lines.push(`    note: ${finding.refutation}`);
  }
  if (reportPath) lines.push("", `  report: ${reportPath}`);
  return lines.join("\n");
}

export function renderMarkdown(run: PipelineRun, meta: ReportMeta): string {
  const lines = [
    `# GreenGate review · ${meta.pipeline}`,
    "",
    `- verdict: **${run.verdict.verdict}**`,
    `- head: \`${meta.headSha}\``,
    `- cost: ${money(run.usage)} (${tokens(run.usage)})`,
    `- evidence: ${run.evidence.validated} validated, ${run.evidence.downgraded} downgraded, ${run.evidence.discarded} discarded, ${run.evidence.trimmed} trimmed`,
    "",
  ];

  if (run.verdict.reasons.length > 0) {
    lines.push("## Reasons", "", ...run.verdict.reasons.map((reason) => `- ${reason}`), "");
  }
  if (run.inconclusive.length > 0) {
    lines.push("## Inconclusive", "", ...run.inconclusive.map((reason) => `- ${reason}`), "");
  }

  if (run.gates.length > 0) {
    lines.push("## Gates", "", "| gate | result | detail |", "| --- | --- | --- |");
    for (const gate of run.gates) {
      lines.push(`| ${gate.name} | ${gate.ok ? "pass" : "fail"} | ${gate.detail ?? ""} |`);
    }
    lines.push("");
  }

  lines.push(
    "## Lenses",
    "",
    "| lens | provider | model | findings | cost | status |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const lens of run.lensRuns) {
    lines.push(
      `| ${lens.bot} | ${lens.provider} | ${lens.model} | ${lens.findings} | ${money(lens.usage)} | ${
        lens.error ? `failed: ${lens.error}` : "ok"
      } |`,
    );
  }
  lines.push("");

  lines.push("## Findings", "");
  if (run.findings.length === 0) {
    lines.push("No findings.", "");
  }
  for (const finding of run.findings) {
    lines.push(
      `### ${finding.id} · ${finding.severity} · ${finding.status}`,
      "",
      `\`${finding.file}:${finding.line}\` (${finding.side}) — ${finding.title}`,
      "",
      finding.body,
      "",
      `- lens: ${finding.lens}`,
      `- confidence: ${finding.confidence}`,
      `- evidence: \`${JSON.stringify(finding.evidence)}\``,
    );
    if (finding.suggestion) lines.push(`- suggestion: ${finding.suggestion}`);
    if (finding.refutation) lines.push(`- note: ${finding.refutation}`);
    lines.push("");
  }

  if (run.pack.ignored.length > 0) {
    lines.push("## Ignored files", "", ...run.pack.ignored.map((path) => `- ${path}`), "");
  }

  return lines.join("\n");
}

export function reportJson(run: PipelineRun, meta: ReportMeta, reportPath?: string): unknown {
  return {
    schemaVersion: 1,
    pipeline: meta.pipeline,
    headSha: meta.headSha,
    verdict: run.verdict.verdict,
    reasons: run.verdict.reasons,
    findings: run.findings,
    lensRuns: run.lensRuns,
    usage: run.usage,
    evidence: run.evidence,
    gates: run.gates,
    inconclusive: run.inconclusive,
    pack: { files: run.pack.stats, ignored: run.pack.ignored },
    reportPath,
  };
}

/** Writes `.greengate/runs/<timestamp>-<sha>/report.md` and returns the relative path. */
export function writeReport(cwd: string, run: PipelineRun, meta: ReportMeta): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const sha = meta.headSha.slice(0, 12) || "nogit";
  const relative = join(".greengate", "runs", `${stamp}-${sha}`, "report.md");
  const full = resolve(cwd, relative);
  mkdirSync(resolve(cwd, ".greengate", "runs", `${stamp}-${sha}`), { recursive: true });
  writeFileSync(full, renderMarkdown(run, meta));
  return relative;
}
