# Templates

Both templates are complete pipelines. Copy the directory to the repository root or let
`greengate init` write the default and edit `policy` to match the strict variant.

| template | failOn | maxFindings | budget |
| --- | --- | --- | --- |
| `review-only` | `critical`, `important` | 25 | $1 / 15 min |
| `review-strict` | `critical`, `important`, `minor` | 50 | $2 / 20 min |

The prompts are the same texts that `init` writes. Providers are `codex` in both
templates; switch any bot to `claude` or use `--provider` to force one. Gates and test
signals are not executed in M2; see `docs/pipeline.md`.
