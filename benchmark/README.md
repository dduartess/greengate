# Benchmark

Four patches with known outcomes: two real defects and two clean changes. The script runs
the full pipeline (three lenses + refuter) and matches findings against `case.json` by file
and a regex on title + body. A finding that matches nothing is a false positive; an
expectation with no finding is a false negative.

```sh
bun scripts/benchmark.ts --provider codex --budget 0.5 --out benchmark/results/run.json
bun scripts/benchmark.ts --provider fake   # plumbing check, no model
```

## Cases

| case | kind | expected |
| --- | --- | --- |
| `null-user` | bug | undefined ID lookup; lost fallback |
| `race-counter` | bug | lost update between read and write |
| `clean-version` | clean | none |
| `clean-guard` | clean | none |

## Codex run · 2026-12-07

Provider default model, one run per case, `--budget 0.5`. Codex reports tokens, not USD, so
cost is `n/a`.

| case | verdict | findings | TP | FP | FN |
| --- | --- | --- | --- | --- | --- |
| clean-guard | GO | 0 | 0 | 0 | 0 |
| clean-version | GO | 0 | 0 | 0 | 0 |
| null-user | NO-GO | 1 | 1 | 0 | 1 |
| race-counter | NO-GO | 1 | 1 | 0 | 0 |
| **total** | | **2** | **2** | **0** | **1** |

Precision **100%**, recall **66.7%**. The miss is the second defect in `null-user`: the
panel merged it into the finding about the undefined lookup, so one finding covers only one
expectation. The clean cases produced no findings.

Limitations: four cases is a smoke benchmark, not a statistically useful sample; one
provider, one run, no temperature control. Add cases and record the provider, model, date
and result file.
