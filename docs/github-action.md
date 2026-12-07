# GitHub Action

The composite action installs Bun, installs the configured provider CLI and runs
`greengate review --pr` with `--post`.

```yaml
name: review
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  greengate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dduartess/greengate@main
        with:
          provider: codex
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

For Claude:

```yaml
      - uses: dduartess/greengate@main
        with:
          provider: claude
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

Inputs: `provider`, `model`, `budget`, `pipeline`, `post` (default `true`) and
`token` (default `github.token`). The token needs `pull-requests: write`.

The report is written to `.greengate/runs/action/report.md` in the workspace. Add
`actions/upload-artifact` if you want it outside the run.

## Notes

- The action runs on the `pull_request` event. Forks get a read-only token, so the
  comment step fails there by design; do not switch to `pull_request_target` and run
  untrusted code with a write token.
- The provider CLI is installed from npm and authenticated with the API key in `env`.
  Codex does not report USD cost; the comment shows tokens. Claude reports
  `total_cost_usd`.
- The action runs the gates declared in `.greengate.yml`; keep install/test/lint/typecheck
  in that file if you want them to block the verdict.
- Gates execute commands from the checked-out PR. A PR can edit `.greengate.yml`, so the
  job token is reachable by that code. If that matters, run reviews only for trusted
  branches, or split review (read-only token) from posting (separate job and artifact).
- `NO-GO` does not fail the job yet. Block on the verdict by parsing the JSON output
  in a later step or by waiting for the `--fail-on` flag.
