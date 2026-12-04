# Security

## How to report

Open a **private security advisory** at
`https://github.com/dduartess/greengate/security/advisories/new`.

Do not open a public issue, and do not paste a token, confidential diff or customer data.
If the report needs a code snippet, use a minimal, fictional example.

Include:

- version or commit;
- operating system and Bun version;
- provider used, if relevant;
- steps to reproduce;
- impact and what you expect to happen.

## Scope

- Secret leakage in logs, reports, provider context or Git history.
- Command execution outside a sandbox or with host credentials.
- Prompt injection that changes the pipeline, the verdict or permissions.
- A provider that ignores the budget or reaches files outside the repository.
- A write failure on the PR: comment on the wrong PR, unintended push, automatic merge.

## Out of scope

- A review hallucination with no security impact. That is quality, not a vulnerability.
- Provider plan or quota limits.
- An attack that requires control of the user's machine or the provider.

## Supported versions

Pre-alpha. Only `main` receives fixes. When there is a release, the table goes here.

## Commitment

Response within 7 days. Fixing a critical flaw takes priority over any feature.
