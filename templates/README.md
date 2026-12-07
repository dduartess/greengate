# Templates

Both templates are complete pipelines. Copy the directory to the repository root or let
`greengate init` write the default and edit `policy` to match the strict variant.

| template | failOn | maxFindings | budget |
| --- | --- | --- | --- |
| `review-only` | `critical`, `important` | 25 | $1 / 15 min |
| `review-strict` | `critical`, `important`, `minor` | 50 | $2 / 20 min |

Gates are opt-in and only run commands present in `.greengate.yml`; `init` adopts only
scripts the repository already declares. See `docs/pipeline.md`.
