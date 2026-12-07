# Providers

GreenGate never calls a provider API directly. It runs the official CLI already
authenticated on the machine. The contract lives in
`packages/core/src/contracts/provider.ts`; an adapter maps one CLI to
`detect()` and `run()` and yields `text`, `usage`, `done` or `error` events.

| id | command | structured output | cost |
| --- | --- | --- | --- |
| `codex` | `codex exec --json --sandbox read-only --output-schema <file> -` | JSON Schema file | not reported; tokens only |
| `claude` | `claude -p --output-format json --tools "" --json-schema <json>` | JSON Schema argument | `total_cost_usd` |
| `fake` | in-process | n/a | 0 |

Selection: `--provider <id>`; without it the CLI picks the first installed of
`codex` and `claude`. `doctor` shows detection. Login is not verified at this stage,
so a provider can be installed and still fail on the first run.

Budget: `--budget <usd>` is checked against the reported cost after the run.
`maxMinutes` is enforced as a process timeout. Adapters that do not report cost show
`n/a`.

Structured output is constrained by `FINDINGS_SCHEMA` in
`packages/core/src/findings.ts`. The schema uses only keywords accepted by OpenAI
structured outputs (no `minLength`, `minimum`, `const` or `oneOf`), because Codex
rejects the rest. The parser then enforces the stricter rules (positive line,
non-empty strings, confidence in `[0, 1]`) and fails loudly on violations.

M1 adds the context pack, panel, refuter, evidence validation, verdict, report and
history; see [Pipeline](pipeline.md). Gates and test signals are still M2 work.

## Adding an adapter

1. Add `<id>.ts` exporting a `Provider` and a pure parser for the CLI output.
2. Keep `run()` offline in tests; parse fixtures instead of spawning the CLI.
3. Document the command, structured-output flag and cost source in the table above.
