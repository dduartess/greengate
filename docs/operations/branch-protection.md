# Branch protection

The repository uses two permanent branches:

- **`develop`**: integration. Every feature, fix, documentation or harness change lands
  here through a PR.
- **`main`**: releases only. A PR to `main` must come from `develop` and be titled
  `chore(release): ...` or `release: ...`.

Both branches are protected. The maintainer can apply the rules with:

```sh
bash scripts/setup-branch-protection.sh dduartess/greengate
```

The script requires `gh` authenticated with administration permission on the repository.

## Required checks

`develop`:

- `quality`
- `docs`
- `commits`
- `architecture`
- `gitleaks`
- `secrets`
- `audit`

`main` requires the same checks plus:

- `release-source`

`release-source` is produced by `.github/workflows/release-guard.yml`. It fails when the PR
does not come from `develop` or when the title does not start with `release:` or
`chore(release):`. A PR from any other branch cannot merge into `main`.

`codeql` and `scorecard` run but do not block the merge at first, because they depend on
GitHub features and result publishing. When they are stable, add them to the script.

## Applied configuration

- Required PR on both branches.
- 0 required approvals: the project is solo at first. GitHub does not allow self-approval,
  so 1 approval would block the only maintainer. When there is more than one maintainer,
  change it to 1.
- Required checks and an up-to-date branch before merge.
- Linear history.
- Force push disabled.
- Branch deletion disabled.
- Conversation resolution before merge.
- Administrators subject to the rules (`enforce_admins: true`). A direct push to `develop`
  or `main` is refused, even for the owner.

## How a change flows

1. Branch from `develop`: `feat/...`, `fix/...`, `docs/...` or `chore/...`.
2. Commit in Conventional Commits, with documentation in the same commit.
3. Open a PR to `develop` with the template filled in.
4. Green CI and a resolved conversation.
5. Squash merge into `develop`.

## How a release flows

1. Open a PR from `develop` to `main` titled `chore(release): vX.Y.Z` (or
   `release: vX.Y.Z`).
2. Wait for `release-source` and every required check.
3. Squash merge into `main`.
4. Run the **release** workflow from `main` with the same version. It validates the format,
   refuses an existing tag and creates the tag and GitHub Release with generated notes.

The first bootstrap release landed before `release-guard` existed on `main`. From the second
release onward, the guard is mandatory.

## Emergency

With `enforce_admins: true`, even the owner cannot push directly. If a broken check blocks a
critical fix, temporarily disable the protection through the API, land the fix through a PR,
and restore the rules. Record the reason in the PR. This is intentionally harder than
bypassing a check.
