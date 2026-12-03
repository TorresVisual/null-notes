# `nullnotes` CLI

## Summary

A command that reads and edits a Null Notes workspace from a shell or a coding agent. It prints one JSON line per call. It works with the app open or closed: if no app is running, the first call starts a hidden instance, so a cold start takes 1–3 s.

## Where

- [commands.rs](../../../src-tauri/cli/src/commands.rs): the command table and its flags
- [client.rs](../../../src-tauri/cli/src/client.rs): sends one request over the pipe and reads one response
- [workspace.rs](../../../src-tauri/cli/src/workspace.rs): workspace resolution
- [exit.rs](../../../src-tauri/cli/src/exit.rs): the exit-code table
- [protocol.rs](../../../src-tauri/cli/src/protocol.rs): wire types, mirrored from the server
- [main.rs](../../../src-tauri/cli/src/main.rs): argument parsing and the launch path
- [docs/cli.md](../../cli.md): the user-facing contract that this page explains

## How it works

The CLI is a thin client with no domain logic. It parses arguments, resolves the workspace, and sends `{token, command, args}` as one line to the app's pipe. The app runs the matching command and returns `{ok, result}` or `{ok:false, error}`. See [pipe-server.md](pipe-server.md) for the server side.

Workspace resolution, in order:

1. `--workspace <dir>`.
2. The nearest parent of the current directory that holds a `.workspace.json`. A folder with only a `README.md` does not count.
3. A current directory inside an entry of `recent-workspaces.json`.
4. The most recent recent-workspace entry.

Output is JSON on stdout only. Diagnostics go to stderr. Paths are workspace-relative with forward slashes, and the root is `""`.

## Invariants and gotchas

- Writes go through the app's save path (`write_atomic`, reindex on write), so `search` sees new text on the next call.
- Exit `5` means the user has unsaved edits in that note. Nothing was written. Wait, or write elsewhere; do not retry in a loop.
- `note delete` and `folder delete` move to the app trash. Permanent delete, emptying the trash, and push, pull and clone are not exposed.
- Process-spawning commands (`code_run`, `editor_launch`, `terminal`, `git_credentials`, `window`) are never reachable. See [pipe-server.md](pipe-server.md).
- Multi-line content goes through `--content -` on stdin. Shell quoting mangles Markdown.
- Concurrent `note append` calls to one note are serialised, so all of them land.
- A workspace opened only by the CLI never enters the recent list.

## Why

- **The app is the server.** A standalone binary that read `index.db` directly would need about 100 commands refactored away from `State<DbPool>`, and would add a second `index.db` writer racing the watcher. The user chose the app-as-server route, which accepts a 1–3 s cold start. ([cli-design.md](../../../docs/specs/cli-design.md), Approaches.)
- **JSON only, no human format.** Agents are the primary consumer. The human surface is the [TUI](cli-tui.md). ([cli-design.md](../../../docs/specs/cli-design.md), Output.)
- **Distinct exit codes.** An agent must tell "the user is typing in this note" (5) from "the app is unreachable" (4) and "the protocol is out of date" (7). A single failure code would force blind retries.
- **Sibling crate, not a second `[[bin]]`.** The plan moved the CLI to `src-tauri/cli/`, which has no Tauri or pdfium link. This is the shipped layout. ([cli-design.md](../../../docs/specs/cli-design.md), Changes found while planning; [cli.md](../../../docs/plans/cli.md).)

## Tests

- Unit tests in `src-tauri/cli/src` (`commands.rs`, `workspace.rs`, `client.rs`, `exit.rs`) and [tests/tui_entry.rs](../../../src-tauri/cli/tests/tui_entry.rs). Run `cargo test` from `src-tauri/cli/`, which has its own `Cargo.toml`.
- Command dispatch has no direct unit test; see [pipe-server.md](pipe-server.md).
- [skills.test.ts](../../../src/lib/skills.test.ts) fails when the agent skill's command table drifts from [docs/cli.md](../../cli.md).
