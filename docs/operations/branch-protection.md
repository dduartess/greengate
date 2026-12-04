# Branch protection

The repository uses a required PR on `main`, required checks, linear history and no force
push or branch deletion. The maintainer can apply it with:

```sh
bash scripts/setup-branch-protection.sh dduartess/greengate main
```

The script requires `gh` authenticated with administration permission on the repository.

## Required checks

- `quality`
- `docs`
- `commits`
- `architecture`
- `gitleaks`
- `secrets`

`dependency-review`, `codeql` and `scorecard` run but do not block the merge at first,
because they depend on GitHub features and result publishing. When they are stable, add
them to the script's list.

## Applied configuration

- Required PR for `main`.
- 0 required approvals: the project is solo at first. When there is more than one
  maintainer, change it to 1.
- Required checks and an up-to-date branch before merge.
- Linear history.
- Force push disabled.
- Branch deletion disabled.
- Conversation resolution before merge.
- Administrators subject to the rules? Not at first. The script uses
  `enforce_admins: false` so the maintainer can unblock an emergency. This is an explicit
  trade-off: with a single maintainer, locking your own exit costs more than it protects.

## Expected flow

1. `feat/`, `fix/` or `docs/` branch from `main`.
2. Commit in Conventional Commits, with documentation in the same commit.
3. PR with the template filled in, including documentation impact.
4. Green CI and a resolved conversation.
5. Merge through the button, with no force push.
