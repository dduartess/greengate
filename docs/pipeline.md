# Pipeline

`review` runs the pipeline from `.greengate.yml`. Without a file it falls back to the
built-in single-lens pipeline, so `review --diff` still works before `init`.

```sh
greengate init                        # writes .greengate.yml and .greengate/prompts/
greengate review --base develop       # panel, refuter, evidence, verdict
greengate review --diff change.patch --provider codex --out report.md
greengate runs list
greengate runs show <id>
greengate runs clean --older-than 30
```

## Flow

1. **Context pack**: diff, touched files under `maxFileLines`, repository rules
   (`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.editorconfig`, lint and TypeScript
   configs), and the ignored list (lockfiles, binaries, `node_modules`, `dist`).
   A patch never reads a file outside the repository.
2. **Panel**: every bot in the configured panel runs concurrently. A lens that fails
   does not stop the others; the run becomes `INCONCLUSIVE`.
3. **Dedupe**: findings with the same file, line and title keep the strongest one.
   The panel assigns `F-001`, `F-002`, ... in severity order.
4. **Refuter**: classifies each finding as `confirmed`, `refuted` or `unconfirmed`
   and may only answer for ids it received. The playbook requires every id once, so
   duplicates are refuted with `duplicate of <id>`.
5. **Evidence**: `checkEvidence` verifies the file, side and line exist in the diff and
   that the evidence is not empty. Failure downgrades the finding to `unconfirmed`.
6. **Verdict**: `INCONCLUSIVE` for a failed lens, a failed refutation, an exceeded
   budget or an oversized diff; `NO-GO` for a confirmed `critical`/`important`
   finding; otherwise `GO`.
7. **Report**: `.greengate/runs/<timestamp>-<sha>/report.md`, also available as
   terminal, markdown or JSON. `--out <path>` overrides the location.
8. **History**: SQLite at `$XDG_DATA_HOME/greengate/greengate.db`
   (fallback `~/.local/share`). A rerun on the same `head_sha` and pipeline points at
   the previous run. `--no-history` skips it, and a history failure never fails a review.

## Limits in M1

- Gates configured in `policy`/`gates` are not executed yet; the verdict uses findings,
  budget, provider failures and the context-pack limit.
- Test signals (`install`/`test`/`lint`/`typecheck`) are not collected yet.
- `--pr` and `--post` arrive in M2.
- Codex does not report USD cost, so its runs show `cost: n/a` and tokens. Claude
  reports `total_cost_usd`.
- Budgets are enforced per provider call when the provider reports cost, and rechecked
  for the whole run; a call that already overspent still finishes before the
  `INCONCLUSIVE` verdict.
