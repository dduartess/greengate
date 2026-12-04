# Harness architecture

The repository is a workspace of small packages with explicit boundaries. The goal is for
the review engine to grow without becoming a monolith and for any contribution to know
where it belongs.

## Layout

```text
packages/
  core/        contracts, diff, evidence, verdict. Depends on nothing.
  pipeline/    .greengate.yml schema and parser. Depends on core.
  providers/   provider adapters (codex, claude, fake). Depends on core.
  cli/         doctor and review commands. Depends on core, pipeline and providers.
templates/     ready-to-copy pipelines.
scripts/       local gates (docs, secrets, architecture) and verification.
docs/          ADRs, specs, gates and operations.
.githooks/     pre-commit, commit-msg and pre-push.
.github/       CI, security, dependabot and PR template.
```

## Boundaries

| Package | May import | May not |
| --- | --- | --- |
| `core` | nothing | any other package |
| `pipeline` | `core` | `providers`, `cli` |
| `providers` | `core` | `pipeline`, `cli` |
| `cli` | `core`, `pipeline`, `providers` | anything else |

Additional rules:

- No package imports another package's internal path (`../other/src/...`). Use the
  `@greengate/*` alias.
- Tests are outside the boundary check.
- `scripts/` and `.github/workflows/` are harness: they change with documentation and do
  not follow the package rules.

The `architecture` gate reads imports from `packages/*/src/**/*.ts` and fails when the rule
is violated. The implementation lives in `scripts/lib/architecture.ts` and has its own
test.

## Execution model

1. A run is a PR and a `head_sha`, never a conversation.
2. Each phase opens a fresh provider session and discards it at the end.
3. Artifacts cross phases: diff, `Finding[]`, gate output, report.
4. The model writes findings; code validates evidence, applies gates and computes the
   verdict.
5. The `fake` provider is deterministic and network-free, used in every CI test.

## Where each thing goes

- **New provider:** `packages/providers/src/<id>.ts` implementing `Provider`, a contract
  test in `packages/providers/test/`, and one line in `providers/src/index.ts`.
- **New phase:** `packages/pipeline/src/schema.ts` and the executor in `packages/core` or
  whichever package the phase needs. The schema must stay compatible with `version: 1`.
- **New local gate:** `scripts/` and a step in `scripts/verify.ts`; document it in
  `docs/contributing/gates.md`.
- **New template:** `templates/<name>/.greengate.yml` and prompts in
  `templates/<name>/prompts/`.

## Decisions

- [ADR-0001: local-first, user subscription and official CLI](../adr/0001-local-first-byo-cli.md)
- [SPEC-0001: review-only MVP](../spec/0001-mvp-review-only.md)
