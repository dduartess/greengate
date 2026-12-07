# GreenGate

**Working name.** Local-first code review and verification using the model subscription
you already pay for.

> Status: pre-alpha. The harness (workspace, contracts, gates and hooks) is in place. The
> review engine is at M0: `doctor` and `review --dry-run` work; the panel, evidence and PR
> publishing come in the next phases.

## The problem

In a vibe-coding workflow, the PR arrives faster than review can follow. Existing review
tools are SaaS: they use the vendor's key, charge per use and receive your code on a
third-party server. Anyone already paying for ChatGPT, Claude or Gemini ends up paying
twice.

## The proposal

A local runner that:

1. uses the **official CLI** already authenticated on your machine (`codex`, `claude`,
   `gemini`, `opencode`) or an API key;
2. builds a **context pack** with the diff, repository rules, test signals and task,
   instead of resending conversation history; credentials are redacted first;
3. runs a **panel of independent reviewers** and a refuter;
4. requires **verifiable evidence** for every finding;
5. computes a **deterministic verdict** from gates and findings.

No code leaves for a GreenGate server. The only external destination is the provider you
choose.

## Principles

- **Local-first.** Privacy by construction, no multi-tenancy.
- **BYO provider.** You connect your subscription; we never resell tokens.
- **Ephemeral run, bot as profile.** Each phase opens a fresh session and discards it.
  Artifacts cross phases, never conversation.
- **Pipeline as code.** The pipeline lives in the repository and runs on any project.
- **Verdict is code.** The model writes findings; gates decide the outcome.
- **Evidence over opinion.** A finding without proof becomes "unconfirmed".

## Planned usage

```sh
npx greengate doctor                  # which providers are ready
npx greengate init                    # creates .greengate.yml
npx greengate review --base develop   # reviews the branch before the PR
npx greengate review --pr 123 --post  # reviews and comments on the PR
npx greengate runs show <id>          # verdict, findings and cost
```

## Harness and gates

The harness already protects the base:

- Bun workspace with `packages/core`, `pipeline`, `providers` and `cli`;
- provider, diff, evidence, finding and verdict contracts;
- `.greengate.yml` schema and parser, with the `review-only` template;
- CLI with `doctor`, `init`, `review`, `runs`, `--pr` and idempotent `--post`;
- composite GitHub Action and `review-only`/`review-strict` templates;
- gates for architecture, documentation, secrets, lint, format, types, tests and build;
- `pre-commit`, `commit-msg` and `pre-push` hooks;
- CI with CodeQL, gitleaks, `bun audit` and scorecard.

```sh
bun install              # installs and configures the hooks
bun run verify           # runs every local gate
bun packages/cli/src/index.ts doctor
bun packages/cli/src/index.ts review --diff changes.patch --dry-run
bun packages/cli/src/index.ts review --diff changes.patch --provider codex
```

## Documentation

- [ADR-0001: local-first, user subscription and official CLI](docs/adr/0001-local-first-byo-cli.md)
- [SPEC-0001: review-only MVP](docs/spec/0001-mvp-review-only.md)
- [Harness architecture](docs/architecture/harness.md)
- [Gates](docs/contributing/gates.md)
- [Providers](docs/providers.md)
- [Pipeline](docs/pipeline.md)
- [GitHub Action](docs/github-action.md)
- [Release](docs/release.md)
- [Branching and protection](docs/operations/branch-protection.md)

## Roadmap

| Milestone | Deliverable |
| --- | --- |
| M0 | provider contract, `fake`, Codex and Claude, review of a diff |
| M1 | context pack, 3-lens panel, refutation, evidence, verdict |
| M2 | PR comment, GitHub Action, templates |
| M3 | precision and cost benchmark, v0.1 |
| v0.2 | fixing confirmed findings (SPEC-0002) |
| v0.3 | QA with an ephemeral stack and browser (SPEC-0003) |

## Benchmark

Four seeded/clean cases, three lenses plus refuter. Latest Codex run: **100% precision,
66.7% recall**, both clean cases `GO`. Method, cases and limitations are in
[benchmark/README.md](benchmark/README.md).

```sh
bun scripts/benchmark.ts --provider codex --budget 0.5
```

## License

Apache-2.0. See [LICENSE](LICENSE).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Natural contributions are provider adapters,
pipeline templates and benchmark fixtures. Every code change requires documentation in the
same commit or PR.
