# Note history

## Summary

For a workspace with Git auto-commit on, a History panel under the note lists the commits that touched it. Click one to read that version and restore it. Separately, every note keeps its last ten saved versions on this machine as a safety net.

## Where

- [NoteHistoryPanel.tsx](../../../src/components/NoteHistoryPanel.tsx): the panel, mounted only when the workspace is a Git repo.
- [git.rs](../../../src-tauri/src/commands/git.rs): `list_note_history`, `read_note_at_commit`.
- [versions.rs](../../../src-tauri/src/commands/versions.rs): `snapshot`, called from `reindex_note`.

## How it works

**Git history.** `list_note_history` runs `git log --follow` for the note's path, newest first, capped at 20, and returns SHA, time and subject. `read_note_at_commit` runs `git show <sha>:<path>`. `<rev>:<path>` needs a path relative to the repo root, so it is computed from `rev-parse --show-toplevel`; that matters when the workspace is a subfolder of a code repo. Restore hands the old text to the same `save` the editor uses, so it is an ordinary edit and becomes the next commit. If the buffer has unsaved changes the user confirms first.

**Local versions.** On each reindex, `snapshot` stores the content under `<app-data>/versions/<note-key>/<ms>.md` unless it equals the latest one, and prunes to the last 10. `<note-key>` is an FNV-1a hash of the path. Failures go to the [error log](error-log.md).

## Invariants and gotchas

- Both Git commands are read-only; no `unsafe_repo_state` guard is needed.
- The hash is FNV-1a on purpose: `DefaultHasher` may change between Rust releases and would orphan every history.
- Versions are machine-local and written with `write_atomic` ([storage boundary](storage-boundary.md)).
- Nothing in the UI reads `versions/` yet; it is a recovery aid you reach by hand.
- Git history only reaches users who turned auto-commit on. It is a convenience, not crash recovery.
- The preview is a line diff against the current text ([lineDiff.ts](../../../src/lib/lineDiff.ts)); the original spec only planned plain content.

## Why

The product audit found data safety invisible to the user, but Git is opt-in, so a Git-only feature cannot be the answer for everyone. The panel was scoped to what it is, and the snapshot store covers workspaces without Git. Rejected: a workspace-wide history view (per-note chosen) and a second in-workspace storage system.

## Tests

[NoteHistoryPanel.test.tsx](../../../src/components/NoteHistoryPanel.test.tsx); Rust tests against real temp repos in [git.rs](../../../src-tauri/src/commands/git.rs), including the subfolder case, and in [versions.rs](../../../src-tauri/src/commands/versions.rs). Run: `cargo test`, `npm test`.
