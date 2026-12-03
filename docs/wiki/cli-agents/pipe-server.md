# Pipe server and app lifecycle

## Summary

The running app listens on a local named pipe. The `nullnotes` CLI and the TUI send their requests there. A closed app is started hidden for a CLI call, and it quits again after 10 idle minutes unless the user has shown its window. The user can switch the whole pipe off in Settings.

## Where

- [mod.rs](../../../src-tauri/src/cli_server/mod.rs): server start and the request loop
- [pipe.rs](../../../src-tauri/src/cli_server/pipe.rs): the named pipe, bound per user
- [paths.rs](../../../src-tauri/src/cli_server/paths.rs): pipe name and the token file location
- [protocol.rs](../../../src-tauri/src/cli_server/protocol.rs): request and response types, `PROTOCOL_VERSION`
- [dispatch.rs](../../../src-tauri/src/cli_server/dispatch.rs): the allowlist `match`, one arm per command
- [lifecycle.rs](../../../src-tauri/src/cli_server/lifecycle.rs): headless start, idle quit, promote and shutdown
- [state.rs](../../../src-tauri/src/cli_server/state.rs): the per-path write locks

## How it works

1. The app binds the pipe for the current user and writes a per-launch token to the app-data directory. The token is written only after a successful bind.
2. A request is one line: `{token, command, args}`. The server checks the token and the protocol version, then calls the matching command.
3. Dispatch is a hand-written `match` over command names. A name that has no arm cannot be reached. There is no reflection and no invoke-by-name.
4. Write commands take a per-path lock, so two writes to one note run in turn.
5. Any request resets the idle timer. A CLI-started instance whose window was never shown quits after 10 idle minutes. Once the window has been shown, the instance is a normal session and is never auto-quit.
6. A normal launch of the app asks a running hidden instance to promote itself (show its window) or shut down, depending on whether the launch carries a file or workspace argument.

## Invariants and gotchas

- **Allowlist by construction.** Never exposed: `code_run`, `code_format`, `editor_launch`, `open_note_externally`, `reveal_note`, `terminal`, `git_credentials`, `window`, and anything else that spawns a process or opens UI. Adding a command is a deliberate new `match` arm.
- **A version mismatch is an error, not a fallback.** The response says to update the CLI or the app (exit `7`). Bump `PROTOCOL_VERSION` when the wire changes.
- **Launch with `--headless` must survive the MSIX relaunch.** The CLI waits for the pipe, never for the child process.
- **Dirty buffers.** The backend does not see frontend buffers. The frontend reports its dirty paths, and a write to a dirty note is refused with exit `5`. A hidden instance has no buffers, so its writes always proceed.
- **Settings toggle.** "Allow CLI access" is on by default. When it is off, the server does not start, and the CLI reads `settings.json` itself to say so (exit `6`).
- **Two visible instances.** Only the instance that owns the pipe serves the CLI, so the dirty-buffer refusal covers that instance's windows only.

## Why

- **Named pipe, not an HTTP port.** The per-user name and `reject_remote_clients(true)` keep the pipe local. The token in the user's own app-data directory is the gate. A custom pipe ACL was dropped as unnecessary. The token guards against stale clients and other users, not against malware running as the same user. ([cli-design.md](../../../docs/specs/cli-design.md), Pipe server; Changes found while planning.)
- **Allowlist, not reflection.** A pipe that can reach `code_run` or `editor_launch` is a new injection path for note-derived input. ([cli-design.md](../../../docs/specs/cli-design.md), Anti-goals.)
- **No `tauri-plugin-single-instance`.** It forwards every second launch into one process. That would break Explorer's "Open in" launches and each e2e spec's own app. Promotion over the pipe keeps normal multi-instance behaviour. ([cli-design.md](../../../docs/specs/cli-design.md), Changes found while planning.)
- **Idle quit only for never-shown instances.** A window the user has shown is a session, and quitting it would lose their unsaved work. ([cli-design.md](../../../docs/specs/cli-design.md), Auto-launch.)
- The step-by-step build is in [cli.md](../../../docs/plans/cli.md), Tasks 3 to 5.

## Tests

- Unit tests sit in `paths.rs`, `state.rs`, `lifecycle.rs` and `mod.rs` under `src-tauri/src/cli_server/`. `pipe.rs`, `protocol.rs` and `dispatch.rs` have no tests of their own, so the allowlist and framing are covered only through the callers. Run with `cargo test` in `src-tauri/`.
- The cold-start and search round trip through the real app was specified for e2e in [cli-design.md](../../../docs/specs/cli-design.md). Check the [testing area](../testing/index.md) before relying on it.
