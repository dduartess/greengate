# Gates

Everything that protects the repository lives here. The same gate runs locally and in CI;
CI is the final authority.

## Commands

```sh
bun install              # installs dependencies and configures the hooks
bun run verify           # runs every local gate
bun run lint             # Biome
bun run format:check     # formatting
bun run typecheck        # TypeScript
bun run test             # tests
bun run build            # package builds
bun run docs:check       # documentation per change
bun run secrets:check    # secret scan
bun run architecture:check
```

## What each gate protects

| Gate | Protects | Where |
| --- | --- | --- |
| `architecture` | package boundaries and internal imports | `scripts/check-architecture.ts` |
| `docs` | required documentation on code changes | `scripts/check-docs.ts` |
| `secrets` | token, private key and API key in the repository | `scripts/check-secrets.ts` + gitleaks |
| `lint` | code rules and consistency | Biome |
| `format` | formatting | Biome |
| `typecheck` | types | `tsc --noEmit` |
| `test` | behavior | `bun test` |
| `build` | packaging | `bun run build` |
| `commits` | Conventional Commits | commitlint |
| `dependency-review` | vulnerable or incompatible dependency | GitHub |
| `codeql` | insecure code patterns | GitHub |

## Required documentation

If code changed, documentation changes. The gate treats as code:

- `packages/*/src/**`
- `apps/*/src/**` (when it exists)
- `templates/**`
- `scripts/**`
- `.github/workflows/**`
- `package.json`, `tsconfig.json`, `biome.json`, `commitlint.config.mjs`

It treats as documentation: `docs/**/*.md`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`
and `CODE_OF_CONDUCT.md`. Tests and fixtures do not count as code.

If the change has no documentation impact, declare it in the commit message or PR body:

```text
Docs-Impact: none
```

The waiver is explicit. The gate never accepts omission.

## Local

`bun install` configures `core.hooksPath` to `.githooks`:

- `pre-commit`: secrets in staged files, documentation in the same commit and Biome.
- `commit-msg`: Conventional Commits.
- `pre-push`: `typecheck` and `test`.

`git commit --no-verify` and `git push --no-verify` work, but CI will reject the change.
Use them only in an emergency and explain why in the PR.

## CI

| Workflow | Jobs | When |
| --- | --- | --- |
| `ci.yml` | `quality`, `docs`, `commits`, `architecture` | push to `main` and PR |
| `security.yml` | `gitleaks`, `secrets`, `dependency-review` | push, PR and weekly |
| `codeql.yml` | `analyze` | push, PR and weekly |
| `scorecard.yml` | `scorecard` | weekly and push to `main` |

## When a gate fails

- `docs`: update `docs/` or declare `Docs-Impact: none`.
- `secrets`: remove the secret, rotate the credential and rewrite history if it was already
  pushed. gitleaks does not forgive a secret in an old commit.
- `architecture`: move the type to `core` or use the package's public alias.
- `commits`: rewrite the message in the `type: description` format.
- `quality`: run `bun run lint`, `bun run format` and the tests before pushing.

## Branch protection

`scripts/setup-branch-protection.sh` applies the required checks to `main`. Details in
[branch-protection.md](../operations/branch-protection.md).

## Dependabot

Dependency updates are grouped by minor/patch and major is ignored. A Dependabot PR does
not need its own documentation: CI treats the `dependabot[bot]` actor as
`Docs-Impact: none`. Any other PR must still document. `dependency-review` is skipped for
Dependabot because the bot's PR token is read-only and the dependency diff endpoint
returns 403.

## Formatting

Biome formats and checks code (`.ts`, `.json`, `.mjs`), not Markdown. Documents follow
`.editorconfig` and are reviewed by reading, with no automatic formatter. This avoids a
minor Biome update rewriting docs and breaking the format gate.
