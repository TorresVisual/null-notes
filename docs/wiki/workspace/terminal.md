# Terminal pane

## Summary

`Ctrl+\`` opens a docked terminal at the bottom of the window, rooted at the workspace folder. You can run `claude` or any other command-line tool against the open note. The shell keeps running while the pane is hidden. A button in the pane header types the active note's path at the cursor. Desktop only.

## Where

- [terminal.rs](../../../src-tauri/src/commands/terminal.rs): `terminal_open`, `terminal_write`, `terminal_resize`, `terminal_close`.
- [useTerminal.ts](../../../src/hooks/useTerminal.ts), [TerminalPane.tsx](../../../src/components/TerminalPane.tsx): xterm.js with the fit addon.
- `terminal_shell` setting in [settings.rs](../../../src-tauri/src/commands/settings.rs).
- Process-spawn rules: [commands/CLAUDE.md](../../../src-tauri/src/commands/CLAUDE.md).

## How it works

A real pseudo-terminal (`portable-pty`, ConPTY on Windows) runs the configured shell. A reader thread emits each output chunk as a base64 event, because bytes may split a multi-byte character and Tauri events need valid UTF-8. The frontend decodes to bytes and gives them to xterm, which reassembles partial sequences. Keystrokes go back as plain strings. There is one session, not a set of tabs. The first open spawns it and later opens reuse it.

When the program edits the open note, that is an ordinary external write. The existing watcher reloads a clean buffer or raises the conflict bar on a dirty one. The terminal adds no reload logic.

## Invariants and gotchas

- Hiding the pane is a CSS flip. Only "Kill Terminal" or closing the window ends the process, and window close calls `terminal_close` before `confirm_close` so no shell is orphaned.
- `NULL_NOTES_ACTIVE_NOTE` is set once at spawn and goes stale. The header button inserts the current note's path instead.
- Switching workspaces does not respawn a running shell, so its working directory may be stale. This is a known limitation.
- The shell string is split on whitespace like the editor launcher (`wsl -d Ubuntu` works). Detection fills the setting only when it is empty and never overwrites a typed value.
- Nothing here comes from note text. The shell, workspace and note path are the app's own values.
- Hidden on mobile with the other process-spawning features.

## Why

The ask was "a terminal where I can run `claude` against the open file", which is a terminal feature and not an AI feature, so there is no AI code or key handling. A per-command shell-out fails interactive programs, line editing and TUIs. Launching the OS terminal fails "without leaving the app". Multiple tabs and respawn on workspace switch were left out.

Sources: [terminal-pane-design.md](../../specs/terminal-pane-design.md), [terminal-pane.md](../../plans/terminal-pane.md).

## Tests

- Pure parts (shell tokenizing, empty-shell refusal, detection not overwriting a typed value) are unit tests: `cargo test terminal` and `npx vitest run src/hooks/useTerminal.test.ts`.
- The PTY spawn and IO path is checked by hand: scrollback survives a hide, and no `pwsh` process remains after Kill or window close (`Get-Process`).
