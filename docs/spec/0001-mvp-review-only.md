# SPEC-0001: Local-first PR review MVP

- **Status:** Proposed
- **Date:** 2026-12-03
- **Owner:** GreenGate maintainers
- **Related:** ADR-0001 (local-first, user subscription, official CLI)
- **Target version:** v0.1

## 1. Summary

GreenGate is a local code review runner for PRs. It collects the diff, the repository
context and the project rules, runs a panel of independent reviewers using the provider the
person already pays for, validates the evidence behind every finding and publishes a report
with a verdict and a cost.

This document defines the MVP: **review-only, local-first, no automatic fix and no QA**. The
goal is to prove the central thesis: it is possible to have useful, predictable and cheap
review using the user's subscription, without sending code to a third-party server.

## 2. Goals

1. Review a PR or a local diff with one command, using the official CLI or an API key.
2. Produce findings with verifiable evidence, not opinion.
3. Compute a deterministic verdict from gates and findings.
4. Show tokens and estimated cost per run, per phase and per provider.
5. Be portable: any repository, with rules read from the repository itself.
6. Be extensible: providers and templates are community contributions.
7. Never leak code to a GreenGate server.

## 3. Non-goals for v0.1

- Fixing code automatically (SPEC-0002).
- Starting a stack and running E2E/QA (SPEC-0003).
- A hosted web interface.
- A multi-tenant GitHub App.
- Billing, SSO, teams and centralized permissions.
- Learning memory across runs.
- Automatic merge.

## 4. Audience and use cases

**Primary persona:** a person in vibe-coding, solo or in a small team, already paying for
ChatGPT, Claude or Gemini and wanting a second opinion before opening or merging a PR.

**Use cases:**

- **U1:** "Review my branch before I open the PR." `greengate review --base develop`
- **U2:** "Review PR 2072." `greengate review --pr 2072 --post`
- **U3:** "Review this diff I received." `greengate review --diff changes.patch`
- **U4:** "Which providers do I have ready?" `greengate doctor`
- **U5:** "How much did this review cost?" `greengate runs show <run-id>`
- **U6:** "I want my company's review profile." edit `.greengate.yml`

## 5. v0.1 scope

A run executes:

1. diff and metadata collection;
2. context pack assembly;
3. parallel lens panel;
4. refutation and dedupe;
5. evidence validation;
6. verdict computation;
7. local report and, optionally, a PR comment.

## 6. Functional requirements

### FR-1: `doctor`

- Detects installed CLIs: `codex`, `claude`, `gemini`, `opencode`.
- For each one, reports: installed, authenticated, version, default model when known, and
  declared capabilities.
- Detects API keys in the environment (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
  `GEMINI_API_KEY`) without printing the value, only presence and origin.
- Exits with code 0 when at least one provider is usable; 1 otherwise.
- Never reads a credential file beyond what the authentication test needs.

### FR-2: `init`

- Creates `.greengate.yml` at the repository root.
- Detects the stack from known files (`package.json`, `pyproject.toml`, `go.mod`,
  `Cargo.toml`) and proposes install, test, lint and typecheck commands when they exist.
- Chooses the `review-only` template by default.
- Does not overwrite an existing file without `--force`.
- Fails with a clear message when not inside a Git repository.

### FR-3: `review`

Accepts exactly one scope source:

- `--pr <number>`: collects through `gh` when available, or the GitHub API with a token.
- `--base <ref> --head <ref>`: local diff between refs.
- `--diff <file>`: a ready patch.
- `--staged` or `--unstaged`: working tree.

Flags:

- `--repo <path>`: repository root (default: current directory).
- `--pipeline <path>`: pipeline file (default: `.greengate.yml`).
- `--provider <id>`: forces a provider for every phase.
- `--budget <usd>`: overrides the run budget.
- `--format <terminal|markdown|json>`: output (default: terminal).
- `--out <path>`: writes the report.
- `--post`: publishes a review/comment on the PR, only with `--pr`.
- `--dry-run`: assembles the context pack and prompt but does not call a provider.
- `--seed <n>`: reproducibility for the fake provider in tests.

### FR-4: Scope collection

- Computes `base_sha` as `git merge-base <base> <head>` (never `HEAD~1`).
- Records `head_sha`, `base_sha`, PR title and body, author and labels when available.
- Unified diff, with file name, status (added/modified/deleted/renamed) and added/removed
  line counts.
- List of touched files with language detected by extension.
- Ignores by default: lockfiles, binaries, `dist/`, `build/`, `node_modules/`, vendors and
  files larger than the configured limit. Every ignored file is listed in the report.

### FR-5: Context pack

The context pack is the only input to reviewers. It contains:

1. **Task:** PR title, body and, when available, an external task link/ID.
2. **Diff:** full hunks, with 10 lines of context per side.
3. **Touched files:** full content only when the file is under the configured limit; above
   that, only the hunk regions with 20 lines of context.
4. **Repository rules:** `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.editorconfig`,
   lint/format configs and path rules declared in the pipeline. Only files related to touched
   paths.
5. **Test signals:** when `install`/`test`/`lint`/`typecheck` are configured, the command
   report (summarized output, exit code).
6. **Budget:** maximum pack tokens and truncation policy.

Pack rules:

- The pack is assembled once per run and reused by every lens. Stable prefix to maximize
  provider cache.
- Truncation is explicit. Never cut silently: the report says what was left out and why.
- Repository content is marked as untrusted data in the prompt. Instructions inside code,
  comments or markdown do not change the pipeline.
- Secrets detected by common patterns (`API_KEY=`, PEM private key block, long tokens) are
  redacted before going to the model.

### FR-6: Review panel

- The pipeline defines a `panel` phase with one or more lenses.
- Default lenses for the `review-only` template:
  - `correctness`: bugs, edge cases, nulls, concurrency, swallowed errors.
  - `standards`: repository conventions, readability, duplication, complexity.
  - `spec`: the change fulfills what the PR/task promises; something is missing.
- Each lens is a bot with its own playbook, provider, model and budget.
- Lenses run in parallel, with a configurable concurrency limit.
- Each lens returns findings in the `Finding` schema (section 9.2), not free prose as its main
  deliverable.
- A failing lens does not take down the panel: the run continues and the report marks the
  lens as incomplete.

### FR-7: Refutation and dedupe

- A `refute` phase receives every finding and the same context pack.
- Classifies each finding as `confirmed`, `refuted` or `unconfirmed`, with a justification.
- Deduplicates equivalent findings (same file, nearby line and same cause).
- Cannot invent a new finding: it only classifies the ones it received.
- A `refuted` finding does not enter the verdict but stays in the report for audit.

### FR-8: Evidence validation

Deterministic validator, run before the verdict:

- `file` exists in the diff and `line` falls in a hunk or allowed context.
- `side` (`LEFT`/`RIGHT`) matches the line.
- When the finding cites a symbol, the symbol exists in the file or hunk.
- When the finding cites a command, there is recorded output or the command is reproducible
  by the run.
- A validation failure downgrades to `unconfirmed`, never to `confirmed`.
- The report shows how many findings were validated, downgraded and discarded.

### FR-9: Verdict

The verdict is computed by code, from:

- configured gates (command results);
- confirmed finding counts by severity;
- pipeline policy.

States:

- `GO`: no gate failed and no confirmed `critical`/`important` finding.
- `NO-GO`: a gate failed or a confirmed `critical`/`important` finding exists.
- `INCONCLUSIVE`: a provider failed, the budget was exceeded, the context pack exceeded the
  limit without allowing review, or refutation did not run.

The model never writes the verdict. The model provides findings; code decides.

### FR-10: Report

- Terminal: short summary with verdict, findings, gates, cost and report path.
- Markdown: full report at `.greengate/runs/<timestamp>-<sha>/report.md`.
- JSON: same content, for automation.
- With `--post`: PR review with a summary and inline comments when the line is commentable;
  otherwise, a single PR comment.
- The comment is idempotent per `head_sha`: a rerun replaces the previous one.

### FR-11: Cost and budget

- Normalizes usage per provider: `uncachedInput`, `cachedInput`, `cacheCreation`, `output`.
- Estimated cost from a versioned price table, or provider-reported cost when available.
- Budget per phase and per run. At 80%, the run warns; at 100%, it stops and marks
  `INCONCLUSIVE`.
- The report shows cost per lens and total.

### FR-12: Local history

- SQLite at `$XDG_DATA_HOME/greengate/greengate.db` (fallback `~/.local/share`).
- One run per `head_sha` and pipeline; a rerun creates a new run referencing the previous one.
- `greengate runs list`, `greengate runs show <id>`, `greengate runs clean --older-than`.
- No code content is persisted beyond the run's diff and findings; default retention is 30
  days, configurable.

### FR-13: Providers

Required adapters for v0.1:

- `codex` (CLI)
- `claude` (CLI)
- `gemini` (CLI)
- `opencode` (CLI)
- `api:openai`
- `api:anthropic`
- `fake` (test)

Each adapter declares capabilities and implements `detect` and `run`. `fake` is
deterministic and makes no network calls.

### FR-14: Configuration

- `.greengate.yml` at the root, with a versioned schema (`version: 1`).
- Bots, pipeline, gates, budgets, providers and ignore.
- User config at `$XDG_CONFIG_HOME/greengate/config.yml` for defaults, without overriding the
  repository.
- A schema error points at the offending path and value.

### FR-15: Privacy and logs

- No network call beyond the chosen provider.
- Local log files, with the same redaction patterns as the context pack.
- `greengate review --verbose` shows the assembled prompt only with `--show-context`, never by
  default.

## 7. Non-functional requirements

- **Privacy:** nothing sent to the project's server; telemetry opt-in and anonymous.
- **Portability:** Linux and macOS; Windows via WSL in v0.1.
- **Performance:** a diff of up to 20 files and 2,000 lines finishes within 10 minutes with the
  default budget on a typical CLI provider.
- **Determinism:** with the `fake` provider and the same input, the report is identical.
- **Extensibility:** a new provider without touching the core; a new template without touching
  code.
- **Observability:** each phase records start, end, provider, model, tokens and error.
- **Resilience:** a provider failure does not lose the run; retry with backoff at most twice.
- **Report accessibility:** readable Markdown, not dependent on colored terminal output.

## 8. Architecture

### 8.1 Components

```text
cli
 ├─ doctor, init, review, runs
 ├─ pipeline (parser + validation)
 ├─ core
 │   ├─ scope (git, gh, diff)
 │   ├─ context (pack, rules, redaction, budget)
 │   ├─ phases (panel, refute, gates, verdict)
 │   ├─ findings (schema, dedupe, evidence)
 │   └─ report (terminal, markdown, json)
 ├─ providers (codex, claude, gemini, opencode, api:*, fake)
 └─ store (sqlite: runs, phases, findings, usage)
```

### 8.2 Run flow

```text
queued
  -> collecting      (git/gh: base, head, diff, PR)
  -> packing         (context pack + redaction + budget)
  -> reviewing       (parallel panel)
  -> refuting        (classification + dedupe)
  -> validating      (evidence)
  -> gating          (configured commands)
  -> deciding        (verdict)
  -> reporting       (terminal, markdown, json, --post)
  -> done | failed | inconclusive
```

Each phase is an explicit transition. No LLM decides the next step.

### 8.3 Session

- Each phase opens a new provider session.
- No history between runs. The previous run is read only as an artifact, when the user asks
  for an incremental re-review.
- `resume` is used only to repeat the same phase after a transient error.

## 9. Contracts

### 9.1 Provider

```ts
type Capability = "tools" | "json" | "vision" | "resume" | "mcp";

interface Provider {
  id: string;
  capabilities: Set<Capability>;

  detect(): Promise<{
    installed: boolean;
    authenticated: boolean;
    version?: string;
    defaultModel?: string;
    detail?: string;
  }>;

  run(req: RunRequest): AsyncIterable<ProviderEvent>;
}

interface RunRequest {
  model: string;
  system: string;
  context: ContextPack;
  tools?: ToolSet;
  cwd: string;
  budget: { maxUsd: number; maxMinutes: number; maxSteps: number };
  outputSchema?: JsonSchema;
  signal?: AbortSignal;
}

type ProviderEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; name: string; args: unknown }
  | { type: "tool_result"; ok: boolean; output: string }
  | { type: "usage"; usage: Usage }
  | { type: "done"; text: string }
  | { type: "error"; code: string; message: string };

interface Usage {
  uncachedInput: number;
  cachedInput: number;
  cacheCreation: number;
  output: number;
  costUsd?: number;
}
```

### 9.2 Finding

```ts
type Severity = "critical" | "important" | "minor";
type FindingStatus = "confirmed" | "refuted" | "unconfirmed";

interface Finding {
  id: string;                 // F-001, stable within the run
  lens: string;               // correctness, standards, spec
  severity: Severity;
  title: string;
  body: string;               // why it is a problem, in 1 to 3 sentences
  file: string;               // path relative to the root
  line: number;               // line on the indicated side
  side: "LEFT" | "RIGHT";
  suggestion?: string;
  evidence: Evidence;
  confidence: number;         // 0 to 1, self-assessed
  status: FindingStatus;
  refutation?: string;
}

interface Evidence {
  kind: "diff" | "command" | "symbol" | "test";
  snippet?: string;           // diff or file excerpt
  command?: { cmd: string; output: string; exitCode: number };
  symbol?: string;
}
```

### 9.3 Configuration

```yaml
version: 1
name: review-only

providers:
  default: claude

bots:
  correctness:
    playbook: .greengate/prompts/correctness.md
    provider: codex
    model: gpt-6.1-terra
    budget: { maxUsd: 0.40, maxMinutes: 6 }
  standards:
    playbook: .greengate/prompts/standards.md
    provider: claude
    model: claude-sonnet
    budget: { maxUsd: 0.30, maxMinutes: 6 }
  spec:
    playbook: .greengate/prompts/spec.md
    provider: gemini
    model: gemini-pro
    budget: { maxUsd: 0.20, maxMinutes: 6 }
  refuter:
    playbook: .greengate/prompts/refuter.md
    provider: opencode
    model: deepseek-v4.1
    budget: { maxUsd: 0.10, maxMinutes: 4 }

pipeline:
  - id: review
    type: panel
    bots: [correctness, standards, spec]
    concurrency: 3
    next: refute
  - id: refute
    type: refute
    bot: refuter

gates:
  install: pnpm install --frozen-lockfile
  typecheck: pnpm typecheck
  lint: pnpm lint
  test: pnpm test

policy:
  failOn: [critical, important]
  maxFindings: 25
  requireEvidence: true

budget:
  maxUsd: 1.00
  maxMinutes: 15

context:
  maxDiffLines: 2000
  maxFileLines: 800
  contextLines: 20
  ignore:
    - "**/node_modules/**"
    - "**/dist/**"
    - "**/*.lock"
    - "**/vendor/**"
```

### 9.4 Verdict policy

```text
if provider_error or budget_exceeded or pack_limit_inconclusive -> INCONCLUSIVE
else if any gate failed                                       -> NO-GO
else if a confirmed finding has a severity in failOn          -> NO-GO
else                                                          -> GO
```

## 10. CLI UX

```text
$ greengate doctor
GreenGate 0.1.0

Providers
  codex      ready    gpt-6.1-terra    (CLI 0.173.0)
  claude     ready    sonnet           (CLI 2.x)
  gemini     missing
  opencode   ready    deepseek-v4.1    (CLI 1.x)
  api        openai: no, anthropic: yes (environment)

At least one provider is ready. Run `greengate init`.
```

```text
$ greengate review --pr 2072
GreenGate 0.1.0 · PR #2072 · head 5cf92ef · base develop
Context: 38 files, 1,420 diff lines, 24,310 tokens (pack)
Lenses: correctness (codex), standards (claude), spec (gemini)
Refutation: 11 findings, 4 confirmed, 5 refuted, 2 unconfirmed
Gates: typecheck OK, lint OK, test OK
Verdict: NO-GO
  F-003 important  src/auth/session.ts:88  Session is not invalidated on logout
  F-007 important  src/api/orders.ts:142   Missing ownership check
Cost: US$ 0.37 (uncached 31k, cached 52k, output 4k)
Report: .greengate/runs/2026-12-03T21-10-05Z-5cf92ef/report.md
```

## 11. Errors, quota and fallback

- Provider unavailable: try the next one in the pipeline list, if configured.
- Quota/plan limit: stop the phase, mark the run `INCONCLUSIVE` and say which provider and
  which limit. Never mask it as "nothing found".
- Incompatible CLI version: fail with an update instruction and link.
- Invalid JSON from the model: one retry with a correction instruction; then `unconfirmed`
  and a warning.
- Per-phase timeout: abort the phase, keep what already returned, mark incomplete.

## 12. Security and privacy

- Read-only review: no shell, no writes, no network beyond the provider.
- Repository content is hostile by default: the prompt isolates data from instructions.
- Secret redaction before the provider and before the log.
- No GitHub token written in clear text; when needed, use `gh auth` or an environment
  variable.
- `--post` requires a token with PR scope; never merge, never push.
- Configurable local retention; `runs clean` deletes diff and findings.

## 13. Test strategy

- **Unit:** context pack, redaction, truncation, dedupe, evidence validator, verdict policy.
- **Golden files:** terminal, Markdown and JSON reports for fixed fixtures.
- **Provider contract:** a shared suite every adapter passes, with a process/HTTP mock. No CI
  test calls a real LLM.
- **Integration:** fixture repository with seeded PRs (known bugs), running with a `fake`
  provider that returns scripted findings.
- **Security:** a fixture with prompt injection in a comment and in a file, proving the
  pipeline does not change.
- **Cross-platform:** CI on Linux and macOS; Windows via WSL.

## 14. Metrics and benchmark

The benchmark is part of the product, not an extra:

- A public repository with seeded PRs: correctness, security, standards and spec bugs.
- For each provider: precision, recall, false positives, cost per PR and time.
- Report versioned in `benchmarks/` and published in the README.
- An honest comparison: what GreenGate finds, what it gets wrong and what it costs.
- No invented numbers; every line has a command and a date.

## 15. Milestones and acceptance criteria

### M0: backbone (weekend)

- Provider contract, `fake`, `codex` and `claude`.
- `review --diff` with one lens, terminal and JSON output.
- `doctor` working.

Acceptance: on a machine with Codex and Claude logged in, `doctor` detects both and
`review --diff fixture.patch` produces valid findings with cost.

### M1: panel and verdict (weeks 1 and 2)

- Full context pack, 3-lens panel, refuter, evidence validator and verdict policy.
- Markdown report and SQLite history.
- `init` and `.greengate.yml`.

Acceptance: on a fixture PR with 10 seeded bugs, finds at least 7 of the 10
`critical`/`important` with at most 20% false positives; a clean PR returns `GO` with no
findings; cost stays under budget.

### M2: GitHub and templates (week 3)

- Idempotent `--post` per `head_sha`.
- GitHub Action with an API key.
- `review-only` and `review-strict` templates.
- Provider and pipeline documentation.

Acceptance: the Action runs on a test PR and publishes a review; a rerun does not duplicate
the comment.

### M3: benchmark and v0.1 (week 4)

- Benchmark repository, measurement script, table in the README.
- ADRs, SPEC, CONTRIBUTING, LICENSE.
- v0.1 release with a binary via `npx`.

Acceptance: anyone can install, run on their own repository and see verdict, cost and
evidence in under 10 minutes.

## 16. Open questions

- Final name and license (Apache-2.0 versus MIT).
- TUI versus plain output versus a local web report.
- Incremental re-review per commit versus always against the base.
- Native Windows support.
- How to handle large monorepos (per package versus per diff).
- Per-repository memory in v0.2.
- Opt-in telemetry: what to measure without collecting code.

## 17. Out of scope

- Fixing code and pushing (SPEC-0002).
- QA with a stack, browser and screenshots (SPEC-0003).
- Reviewing issues, documents or design.
- Multi-forge (GitLab, Bitbucket) in v0.1.
- Template marketplace.
- Hosted dashboard.

## Appendix A: finding example

```json
{
  "id": "F-003",
  "lens": "correctness",
  "severity": "important",
  "title": "Session is not invalidated on logout",
  "body": "Logout removes the cookie but keeps the session record valid on the server. An already issued token is still accepted until it expires.",
  "file": "src/auth/session.ts",
  "line": 88,
  "side": "RIGHT",
  "suggestion": "Revoke the session in the store before clearing the cookie.",
  "evidence": {
    "kind": "diff",
    "snippet": "+  res.clearCookie(\"session\");\n+  return ok();"
  },
  "confidence": 0.82,
  "status": "confirmed",
  "refutation": "Confirmed: there is no revocation call on this path."
}
```

## Appendix B: report example

````markdown
# GreenGate · PR #2072

- **Verdict:** NO-GO
- **Head:** 5cf92ef
- **Base:** develop
- **Gates:** typecheck OK, lint OK, test OK
- **Findings:** 4 confirmed, 5 refuted, 2 unconfirmed
- **Cost:** US$ 0.37

## Confirmed

### F-003 · important · src/auth/session.ts:88

Session is not invalidated on logout.

**Evidence**

```diff
+  res.clearCookie("session");
+  return ok();
```

**Suggestion:** revoke the session in the store before clearing the cookie.

## Refuted

- F-001: already handled in `middleware.ts:40`.
````
