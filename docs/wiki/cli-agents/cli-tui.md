# Terminal browser (`nullnotes tui`)

## Summary

A full-screen terminal browser over a workspace, for the person at the shell. It reads notes with their backlinks, searches, triages open tasks, reviews due flashcards, browses tags, restores from the trash, and captures a line or a new note. It does not edit note bodies. Agents do not use it; they use the JSON commands.

## Where

- [tui/mod.rs](../../../src-tauri/cli/src/tui/mod.rs): entry point, terminal setup and restore
- [tui/model.rs](../../../src-tauri/cli/src/tui/model.rs): pure state and `update`
- [tui/view.rs](../../../src-tauri/cli/src/tui/view.rs): pure rendering with ratatui
- [tui/effects.rs](../../../src-tauri/cli/src/tui/effects.rs): the worker thread that makes the blocking pipe calls
- [tui/input.rs](../../../src-tauri/cli/src/tui/input.rs): key mapping
- [tui/query.rs](../../../src-tauri/cli/src/tui/query.rs): inline search filters such as `tag:x`
- [tui/markdown.rs](../../../src-tauri/cli/src/tui/markdown.rs): client-side note rendering
- [tui/tree.rs](../../../src-tauri/cli/src/tui/tree.rs): the folder tree for Notes
- [tui/wire.rs](../../../src-tauri/cli/src/tui/wire.rs) and `tui/views/`: the wire types and one file per view
- [docs/cli.md](../../cli.md): the key table users read

## How it works

The TUI is a pure client of the pipe. Every read and write is an existing wire command, the same one the CLI calls. It has no direct disk or `index.db` access.

The loop is split so the logic can be tested without a terminal. `update(state, msg)` returns the new state and the effects to run. `view(state, frame)` draws it. One worker thread runs the blocking requests and posts results back over a channel. Each slot (search, preview) carries an increasing request id, so a slow answer never overwrites newer input.

Freshness is by refetch: on entering a view, after each TUI write, and on `Ctrl+R`. There is no polling for edits made elsewhere. While the TUI is open it sends a cheap `tags.list` every 5 minutes, so the hidden instance it started is not torn down under a reader.

## Invariants and gotchas

- **While a text input has focus, every key goes to it.** Only `Esc` and `Enter` are special. Otherwise typing `q` would quit.
- **Writes are refused, never forced.** A `dirty_buffer` error leaves the state unchanged and says "Unsaved edits in the app, nothing written".
- **A wiki-link that does not resolve creates nothing.** The GUI creates on click; a stray keypress in a terminal must not write a file.
- **The TUI renders what the server returns.** It must not re-implement SM-2, link resolution or search ranking.
- **Terminal restore on every exit path,** including panic and Ctrl+C.
- **Needs a terminal.** Without a TTY on stdin or stdout the command exits `2` and draws nothing.
- **Empty folders do not show in Notes,** because `note.list` returns notes only.

## Why

- **A subcommand of the existing CLI, not a second binary.** It reuses the client, workspace resolution and exit codes, and it is already on `PATH`. The cost is a larger binary, and agent call latency is unaffected. ([cli-tui-design.md](../../../docs/specs/cli-tui-design.md), Approaches.)
- **No `$EDITOR` hand-off in v1.** Spawning an editor from a note-derived path needs its own process-spawn review. ([cli-tui-design.md](../../../docs/specs/cli-tui-design.md), Non-goals.)
- **Not a second renderer of business rules.** The spec's anti-goals forbid a second SM-2 or search ranking, so card grading and search come from the server. ([cli-tui-design.md](../../../docs/specs/cli-tui-design.md), Anti-goals.)
- **Cards are self-graded for multiple choice.** The wire has no "answer this option" command, so the correct answer is never sent. ([cli-tui-design.md](../../../docs/specs/cli-tui-design.md), Views.)
- The build order and the manual QA checklist are in [cli-tui.md](../../../docs/plans/cli-tui.md).

## Tests

- Unit tests in `tui/model.rs` (state and `update`), `tui/view.rs` (rendering), `tui/input.rs`, `tui/query.rs`, `tui/markdown.rs`, `tui/tree.rs`, `tui/effects.rs` and `tui/wire.rs`. Entry point test: [tui_entry.rs](../../../src-tauri/cli/tests/tui_entry.rs).
- No end-to-end test: the GUI e2e harness cannot drive a terminal. The manual checklist in [cli-tui.md](../../../docs/plans/cli-tui.md) covers cold start, grading, toggling, terminal restore and `NO_COLOR`.
- Run from `src-tauri/cli/` with `cargo test`.
