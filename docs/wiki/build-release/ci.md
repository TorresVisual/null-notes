# Continuous integration

## Summary

Every pull request runs the full check suite on Windows: the app builds, the tests pass, lint and types are clean, the Rust code is formatted, linted and tested, and the secret and dependency scans pass. A failure blocks the pull request. A release reruns the same suite on the tagged commit before it builds anything, so a broken commit cannot ship.

## Where

- [ci.yml](../../../.github/workflows/ci.yml): the check suite, the secret scan and the dependency policy job.
- [release.yml](../../../.github/workflows/release.yml): calls `ci.yml` as a gate before any build.
- [format.yml](../../../.github/workflows/format.yml): manual-only auto-format; not part of the gate.
- [package.json](../../../package.json): the `npm run` scripts the job calls (`build`, `typecheck`, `lint`, `test:coverage`, `check:extension`).

## How it works

`ci.yml` has three triggers: `pull_request`, `workflow_dispatch` and `workflow_call`. The first two are for humans; `workflow_call` lets `release.yml` reuse the same job without copying it.

The `check` job on `windows-latest`:

1. Generates a throwaway signing certificate, packages the identity `.msix`, and downloads `pdfium.dll`. The Explorer context-menu DLL and the `nullnotes` CLI are built next.
2. Installs Node from `.nvmrc` and runs `npm ci`, then `npm run build`, `typecheck`, `lint` and `test:coverage`.
3. Runs `npm run check:extension`, which builds the Null IDE extension against this editor (see [testing](../testing/index.md)).
4. Runs `npm audit` (advisory only, `continue-on-error`), `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` and `cargo audit`.

Two jobs run beside it: a `gitleaks` secret scan over the full history, and `cargo-deny` for each of the three Rust manifests (the app, `cli` and `context-menu-handler`).

## Invariants and gotchas

- Pushes to `main` are not checked. The repo commits straight to `main` with no required pull-request check, so run `npm run check:extension`, `cargo fmt` and `cargo clippy -- -D warnings` locally before pushing (see the project's `CLAUDE.md`).
- `cargo audit` ignores a fixed list of advisory IDs in the workflow. A new advisory fails the job until it is triaged, and the ignore list must be edited in `ci.yml` to pass it.
- No step passes `--locked` to cargo, so a stale `Cargo.lock` entry does not fail the build.
- A release's gate is `ci.yml` run against the tag. If the gate fails, no build runs and nothing is published.
- `format.yml` fixes formatting only when started by hand; CI only checks it.

## Why

The gate lives in the release workflow, not in the release script, because the tag is the thing that ships: the script could be run from any commit, so the tagged commit is the one that must be checked. Making `ci.yml` reusable with `workflow_call` keeps one definition of "green" instead of two copies that drift ([release-pipeline-design](../../../docs/specs/release-pipeline-design.md)).

## Tests

The suite is the tests: `npm test` (vitest), `cargo test` in `src-tauri/`. See [testing](../testing/index.md) for what each layer covers.
