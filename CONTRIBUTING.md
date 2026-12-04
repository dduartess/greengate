# Contributing

The project is pre-alpha. The review engine is still at M0, but the harness is already in
place and it is what keeps the base from rotting.

## Setup

Requirements: Bun 1.4.3, Git and, for future PR commands, `gh`.

```sh
git clone git@github.com:dduartess/greengate.git
cd greengate
bun install
bun run verify
```

`bun install` configures the hooks in `.githooks`.

## Workflow

1. Create a branch: `feat/...`, `fix/...`, `docs/...` or `chore/...`.
2. Write the code and tests.
3. Update documentation in the same commit. The `docs` gate requires it.
4. Run the local gates.
5. Open a PR with the template, explaining what changes and how you proved it.

## Commits

Conventional Commits, in English, imperative:

```text
feat(core): add evidence validation
fix(cli): handle an empty diff
docs: document the architecture gate
chore: update dependencies
```

The `commit-msg` hook validates the format. CI validates it again.

## Required documentation

Every code change brings documentation in the same commit or PR. If there is no
documentation impact, declare it in the message or PR body:

```text
Docs-Impact: none
```

Without the declaration, the gate fails. The rule covers `packages/`, `templates/`,
`scripts/` and `.github/workflows/`.

## What does not land

- A secret, token, private key or credential, not even in a fixture.
- Generated code without the command that generates it.
- A new dependency without a justification in the PR.
- `--no-verify` as a habit. Use it only in an emergency and explain why.
- An architecture change without updating `docs/architecture/harness.md` or an ADR.

## Security

- The runner is local-first. No code leaves for our server.
- Repository content is untrusted data. Code prompts never become instructions.
- Review is read-only. Command execution exists only in a later phase and in a sandbox.
- Report vulnerabilities through [SECURITY.md](../SECURITY.md), never in a public issue.

## License

The license will be defined before the first release, as ADR-0001 says. Until then, the
code is public for reading and review, but not for reuse without permission.
