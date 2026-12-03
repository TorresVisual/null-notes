# Git-only workspace on phones

Covers how a phone holds a workspace: a Git clone in the app container, the in-process Git layer (`git_mobile.rs`), and why phones have no plain-folder mode.

## Summary

A phone workspace is always a Git clone. The app clones an existing desktop workspace into its own storage, shows the notes, and pushes and pulls through the same remote. There is no "pick a folder" on a phone, and no way to start a new workspace from the phone alone. Changes made on the phone reach the desktop only after they are synced, the same way two desktop machines share a repo.

## Where

- [`git_mobile.rs`](../../../src-tauri/src/commands/git_mobile.rs): the mobile replacement for `git.rs`. Built on `gix`, in-process. Compiled for mobile targets only.
- [`git.rs`](../../../src-tauri/src/commands/git.rs): desktop Git, still shells out to the `git` CLI and is unchanged.
- [`git_credentials.rs`](../../../src-tauri/src/commands/git_credentials.rs): the single personal access token, stored in the platform credential store.
- [`github_auth.rs`](../../../src-tauri/src/commands/github_auth.rs): the device-flow sign-in and the repo list from the GitHub API.
- [`gitCredentials.ts`](../../../src/lib/gitCredentials.ts): the frontend side of the stored token.
- [`git-mobile-gix.md`](../../plans/git-mobile-gix.md) and [`git-mobile-push.md`](../../plans/git-mobile-push.md): the plans that built the operations.

## How it works

`git_mobile.rs` implements the same operations as `git.rs`, with the same command names and return types, so the frontend does not branch on platform. The operations are repo-mode detection, unsafe-state detection, auto-commit, push, fetch and compare, fast-forward pull, rebase onto remote, note history at a past commit, and clone. Each command takes the token as an argument. It is never read from `settings.json`.

Clone goes into the app's documents directory on iOS. The SQLite index stays out of the workspace, in the app-data directory, as on desktop: it is rebuildable, so it is not synced.

Pull is a fast-forward only. If the remote has diverged, the state is reported as blocked and nothing is merged. A pull never overwrites uncommitted edits: it returns `Blocked` instead.

## Invariants and gotchas

- `git_mobile.rs` must not shell out. The iOS sandbox forbids it, and the Android app ships no `git` binary.
- `git_mobile.rs` and `git.rs` return the same types. Changing one's shape means changing the other.
- Only HTTPS with a token is supported. There is no SSH key flow in v1.
- `init_notes_repo` is stubbed on mobile: a phone never starts a fresh workspace.
- Fast-forward pull must not overwrite uncommitted edits. A fast-forward that would do so is a bug.
- The token lives in the Keychain or Keystore, never in `settings.json`.

## Why

`git.rs` was built on the desktop CLI so it inherits the user's credential helpers, SSH agent and signing. iOS has none of that, so mobile needs an explicit credential and an in-process Git library. `gix` was chosen because it is pure Rust, with no C library to cross-compile for iOS, which kept one unknown out of the iOS build. Plain-folder access was rejected for phones: the app sandbox does not expose a usable folder, and the Files-app route was judged not worth building until a real workflow needs it.

Sources: [mobile-app-design.md](../../specs/mobile-app-design.md) (Storage & sync, Credentials), [android-parity-shared-mobile-git.md](../../plans/android-parity-shared-mobile-git.md).

## Tests

- `cargo test git_mobile` runs the 36 Rust tests in `git_mobile.rs`. They use real temporary repos built with `gix`, not mocked network calls.
- `cargo test github_auth` and `cargo test git_credentials` cover the token and device-poll logic.
- The end-to-end clone, edit and sync round trip was verified against a local `git http-backend` remote. See [sync verification in the plans](../../plans/mobile-editor-sync-verification.md).
