# Release

## v0.1 checklist

1. `bun run verify` is green.
2. `bun scripts/benchmark.ts --provider codex --out benchmark/results/codex-<date>.json`.
3. Version in the root and workspace `package.json` files matches the tag.
4. `git tag -a v0.1.0 -m "v0.1.0"` after the release PR lands on `main`.
5. Build the binary:

```sh
bun run release:binary
./dist/greengate --version
```

6. Run the `release` workflow from `main` with version `v0.1.0`. It builds the binary,
   creates the tag/release and attaches the `greengate` binary.

## Install

Until the package is on npm, run from source with Bun:

```sh
bunx /path/to/greengate/packages/cli/src/index.ts --help
```

or download the `greengate` binary from the release. The compiled binary embeds the Bun
runtime; Linux x64 is the tested target, so build on each platform for other architectures.

## npm

The CLI currently uses Bun APIs (`bun:sqlite`, `Bun.Glob`) and is not Node-compatible, so
`npx greengate` needs either a Node port or a wrapper that installs Bun. Publishing is
blocked on that decision and on npm credentials. The repository and npm metadata are ready
(`license: Apache-2.0`, version `0.1.0`), but the root package is still `private`.

## License

Apache-2.0. See `LICENSE`. The release notes should link the ADR-0001 decision.
