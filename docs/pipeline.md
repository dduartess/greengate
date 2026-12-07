# Pipeline

`review` runs the pipeline from `.greengate.yml`. Without a file it falls back to the
built-in single-lens pipeline, so `review --diff` still works before `init`.

```sh
greengate init                        # writes .greengate.yml and .greengate/prompts/
greengate review --base develop       # gates, panel, refuter, evidence, verdict
greengate review --diff change.patch --provider codex --out report.md
greengate review --pr 123            # fetches title, body and diff from GitHub
greengate review --pr 123 --post     # comments once; a rerun edits the same comment
greengate runs list
greengate runs show <id>
greengate runs clean --older-than 30
```

## Flow

1. **Gates**: configured commands run sequentially with a 10 minute timeout each. Their
   summary (name, exit code, last 2k of output) goes into the context pack, and a failed
   gate makes the verdict `NO-GO`.
2. **Context pack**: diff, touched files under `maxFileLines`, repository rules
   (`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.editorconfig`, lint and TypeScript
   configs), test signals and the ignored list (lockfiles, binaries, `node_modules`,
   `dist`). Common credentials are redacted before anything reaches a model. A patch
   never reads a file outside the repository.
3. **Panel**: every bot in the configured panel runs concurrently. A lens that fails
   does not stop the others; the run becomes `INCONCLUSIVE`.
4. **Dedupe**: findings with the same file, line and title keep the strongest one.
   The panel assigns `F-001`, `F-002`, ... in severity order.
5. **Refuter**: classifies each finding as `confirmed`, `refuted` or `unconfirmed`
   and may only answer for ids it received. The playbook requires every id once, so
   duplicates are refuted with `duplicate of <id>`.
6. **Evidence**: `checkEvidence` verifies the file, side and line exist in the diff and
   that the evidence is not empty. Failure downgrades the finding to `unconfirmed`.
7. **Verdict**: `INCONCLUSIVE` for a failed lens, a failed refutation, an exceeded
   budget or an oversized diff; `NO-GO` for a failed gate or a confirmed
   `critical`/`important` finding; otherwise `GO`.
8. **Report**: `.greengate/runs/<timestamp>-<sha>/report.md`, also available as
   terminal, markdown or JSON. `--out <path>` overrides the location.
9. **History**: SQLite at `$XDG_DATA_HOME/greengate/greengate.db`
   (fallback `~/.local/share`). A rerun on the same `head_sha` and pipeline points at
   the previous run. `--no-history` skips it, and a history failure never fails a review.

## Gates

Gates are opt-in. `init` only adopts commands the repository already declares in
`package.json` (`test`, `lint`, `typecheck`) plus the install command for the detected
lockfile. Nothing is invented. Add or remove entries under `gates:` to change what runs.

```yaml
gates:
  install: bun install --frozen-lockfile
  test: bun test
  lint: bun run lint
  typecheck: bun run typecheck
```

Secrets in gate output are redacted before reaching a model, and only the last 2k
characters of each gate are kept in the prompt.

## Limits

- Inline comments on commentable lines are not implemented; `--post` publishes one
  summary comment.
- Codex does not report USD cost, so its runs show `cost: n/a` and tokens. Claude
  reports `total_cost_usd`.
- Budgets are enforced per provider call when the provider reports cost, and rechecked
  for the whole run; a call that already overspent still finishes before the
  `INCONCLUSIVE` verdict.
- `init` detects Node/Bun package scripts only; Python, Go and Rust gates must be added
  by hand.
