# ADR-0001: Local-first, user subscription and official CLI under the hood

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** GreenGate maintainers
- **Supersedes:** nothing
- **Related:** SPEC-0001 (review-only MVP)

## Context

Reviewing code and making sure the software actually works became more expensive to do well
at exactly the moment it became cheaper to generate. In vibe-coding workflows, a person
produces PRs quickly, often alone, and has no reliable second opinion. Existing review tools
solve part of this, but almost always as SaaS: they use the vendor's key, charge per use and
receive the code on a third-party server.

At the same time, much of the audience already pays for a model subscription: ChatGPT,
Claude, Gemini. Those subscriptions ship with official CLIs that run locally and are already
authenticated on the person's machine. Ignoring that forces the user to pay twice.

Three lessons from a real multi-agent pipeline shape this decision:

1. **A persistent thread per agent is expensive and contaminated.** Resending the whole
   history on every task increases cost and worsens the decision. A fresh session per task,
   with artifacts between phases, is what makes the outcome predictable.
2. **The model must not decide the flow.** When an LLM orchestrates, cost and outcome become
   a black box. Phases and gates must be code; the model works inside the phase.
3. **Review without evidence is noise.** A finding without a file, a line and proof is an
   opinion. The product must validate the evidence before publishing.

There are also practical constraints: an open-source project, a single maintainer, no
infrastructure to operate, and customer code that must not leave the machine without an
explicit choice. And vendor constraints: a consumer subscription login does not work on a
shared runner, and using one person's account to serve many others violates the terms of use
in most cases.

## Decision

We adopt five decisions that apply to the whole product:

1. **Local-first.** The product runs on the user's machine. No code, diff or finding is sent
   to a GreenGate server. The only external destination is the model provider the user
   chooses.
2. **BYO provider.** The user connects their own subscription or key. GreenGate uses the
   official CLI already authenticated (`codex`, `claude`, `gemini`, `opencode`) or an API key,
   and never resells tokens. We do not bundle third-party logins.
3. **One adapter, many providers.** Every provider implements the same contract and
   normalizes events, usage and cost. The product does not know the difference between CLIs
   and APIs outside the adapter layer.
4. **A run is ephemeral, a bot is a profile.** A run is a PR plus a head SHA, divided into
   phases. Each phase opens a fresh session and discards it at the end. What crosses is a
   structured artifact, never a transcript. A bot is configuration: playbook, model, tools,
   budget and permissions.
5. **Pipeline as code, deterministic verdict.** The pipeline lives in a file in the
   repository, versioned and portable. The model writes findings; code validates evidence,
   applies gates and computes the verdict.

The license is permissive, preferring Apache-2.0 because of its explicit patent grant. MIT
remains acceptable if simplicity of adoption matters more.

## Consequences

### Positive

- **Privacy by construction.** Code goes only to the provider the user chooses. There is no
  multi-tenancy, no cross-customer leak, no retention on our side.
- **The user's cost, not ours.** Someone already paying for ChatGPT or Claude uses what they
  already have. Someone who prefers an API key pays per token, with a per-run budget.
- **No infrastructure to operate.** There is no central queue, database, SSO, billing or
  on-call. The project fits a single maintainer.
- **Aligned with the terms of use.** The official CLI runs with the user's own account, on
  their machine, and is not circumvented.
- **Community adoption.** Adapters and templates are natural contributions, with a clear
  contract and a contract test.
- **Resume and credibility.** A local-first project with a public benchmark of precision,
  cost and time is worth more than another LLM wrapper.

### Negative and trade-offs

- **Setup friction.** Installing a CLI and authenticating is more work than clicking "sign
  in" on a SaaS. `doctor` and `init` exist to reduce it to one command.
- **Subscription quota.** A review consumes a lot of context. The product needs a queue,
  backoff and a clear message when the plan hits its limit.
- **No central telemetry.** Usage metrics and the benchmark depend on local runs and
  contributions. Telemetry is opt-in and anonymous.
- **Provider fragmentation.** Flags, formats and capabilities change. It requires pinned
  versions, contract tests and API fallback.
- **CI needs an API key.** A consumer subscription does not authenticate on a runner. Anyone
  who wants PR automation uses an API key or a self-hosted runner with a logged-in CLI.
- **Windows.** The supported path is WSL at first; native support is a future decision.

### Risks

| Risk | Mitigation |
| --- | --- |
| A CLI breaks or changes its format | Pinned version, isolated adapter, contract test, API fallback |
| A provider changes its terms of use | Use only the official CLI with the user's account; never automate someone else's login |
| Review hallucination | Required evidence, deterministic validator, "unconfirmed" label |
| Too many comments | Finding limit, dedupe, confidence, severity and opt-in for inline comments |
| Untrusted code | Read-only review phase; shell and execution only in a container and with confirmation |
| Unpredictable cost | Per-phase budget, one run per SHA, cheap triage before the strong model |
| Solo maintenance | Narrow scope, fake provider in CI, templates and "good first issue" |

## Alternatives considered

### A. SaaS with our own keys (rejected for v1)

Charge per review and use GreenGate's keys. Rejected because of thin margins,
infrastructure cost, abuse risk, multi-tenancy needs and, mainly, because it misses the
audience that already pays for a subscription and wants privacy.

### B. GitHub Action only (rejected for v1)

Automation in CI only. Rejected because it does not use the user's subscription, requires a
secret in CI and loses the main case: someone coding locally who wants a review before
opening the PR.

### C. Build on the OpenBot server (rejected)

The server is not open source; the persistent thread model is exactly what we want to avoid;
and the product would inherit a heavy operation. We reuse ideas (providers, usage
normalization, the bot concept), not the dependency.

### D. Generic agent framework (rejected)

An SDK for building any agent is not a product and does not solve review. The product's
opinion is the review and QA pipeline, with evidence and gates.

### E. Multi-agent chat (rejected)

Bots talking to each other is expensive, contaminated and unpredictable. The product is a
runner with phases and artifacts; the main interface is the report, not the chat.

## Compliance and security

- The review phase is **read-only**: it reads the repository and the diff, writes nothing and
  runs nothing.
- Repository content is **untrusted data**: instructions found in code, comments or issues do
  not change the pipeline. Only configuration and the playbook give orders.
- No secret is read, logged or persisted. Anything that looks like a secret is redacted
  before going to the model and before going to the log.
- GitHub token with minimal scope (`contents:read`, `pull_requests:write`); never automatic
  merge; push only in an explicit phase and with declared permission.
- Telemetry off by default; when enabled, it is anonymous and carries usage numbers only.

## Implementation notes

- TypeScript, workspaces, binary via `npx`/`bunx`; no mandatory daemon.
- Local state in SQLite, under `$XDG_DATA_HOME/greengate` (or equivalent), for runs, phases,
  findings and usage. No server.
- One package per responsibility: `core`, `providers`, `github`, `pipeline`, `cli`.
- The `fake` provider is a first-class citizen: every CI test uses it, never an LLM.
- The adapter declares capabilities (`tools`, `json`, `vision`, `resume`) and fails clearly
  when a phase needs something the provider does not have.

## Future decisions

- Support for a fix loop and QA with an ephemeral stack (SPEC-0002 and SPEC-0003).
- Memory and learning per repository.
- Self-hosted runner for subscription-based automation.
- Native Windows support.
- Marketplace of templates and bots.

## License decision

**Apache-2.0** (2026-12-07). It keeps the tool permissive for companies and includes an
explicit patent grant, which matters for a developer tool that integrates with provider
CLIs. `LICENSE` holds the full text and every `package.json` declares the SPDX id.
