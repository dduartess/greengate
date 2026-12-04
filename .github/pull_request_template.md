## What changes

<!-- What it does, and why it is worth doing. -->

> Target `develop` for normal changes. A PR to `main` must come from `develop` and be titled
> `chore(release): ...` or `release: ...`.

## Type

- [ ] `feat`: new behavior
- [ ] `fix`: correction
- [ ] `docs`: documentation
- [ ] `refactor`: no behavior change
- [ ] `chore` / `ci` / `build`: harness or infrastructure
- [ ] `test`: test

## Documentation impact

- [ ] I updated `docs/`, `README.md`, `CONTRIBUTING.md` or `SECURITY.md` in this PR.
- [ ] The change has no documentation impact and I declare:

```text
Docs-Impact: none
```

## Security

- [ ] No secret, token or private key in the diff.
- [ ] No repository code execution outside a sandbox.
- [ ] Repository content is still treated as data, never as an instruction.
- [ ] Write/merge permission was not widened without need.

## How I tested

<!-- Commands, relevant output or the run link. -->

## Checklist

- [ ] `bun run verify` passes.
- [ ] Commits follow Conventional Commits.
- [ ] The PR targets `develop`, or targets `main` from `develop` with a release title.
- [ ] A test covers the new behavior or the correction.
- [ ] Package architecture is respected.
