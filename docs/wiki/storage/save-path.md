# The save path

## Summary

You type and the note is on disk a moment later, without a save button. A crash or power cut mid-save leaves either the old note or the new one, never half of each. Search and tags catch up a little later than the file.

## Where

- [notes.rs](../../../src-tauri/src/commands/notes.rs): `write_atomic`, `save_note`, `reindex_note`, `reindex_from_disk`.
- [noteBuffers.ts](../../../src/store/noteBuffers.ts): the debounce timers that call them (see [note buffers](note-buffers.md)).
- [noteSaving.ts](../../../src/editor/noteSaving.ts): turns an edit into the text to save ([block saving](../editor/block-saving.md)).

## How it works

An edit reaches `saveNote` in the buffer. After `SAVE_DEBOUNCE_MS` (600 ms) the buffer calls `save_note`, which checks the path is inside the workspace and calls `write_atomic`: write a hidden sibling temp file, fsync it, rename it over the note. A failed write removes the temp file and the buffer stays dirty.

Once the file is written the buffer schedules `reindex_note` after `REINDEX_DEBOUNCE_MS` (2.5 s). That is where FTS, tags, links, tasks, cards and properties are updated (see [search index](search-index.md)), and where a [local version snapshot](note-history.md) is taken.

On close, `releaseNote` flushes both timers; `beforeunload` flushes every open note.

## Invariants and gotchas

- Note writes go through `write_atomic`, never `tokio::fs::write`. A half-written `.md` is corruption.
- `save_note` does no database work. Merging it with `reindex_note` puts SQLite on the keystroke path.
- A failed save keeps the buffer dirty and shows an error chip; it must never look saved.
- Temp files are named `.<note>.<uuid>.tmp`; the watcher ignores them ([watcher](watcher-and-conflicts.md)).
- Other files written by the app (canvases, bookmarks, `.workspace.json`) have their own writers; `.workspace.json` is plain `tokio::fs::write` because it is rebuildable UI state.
- Never write `getMarkdown()` as the note; see [block saving](../editor/block-saving.md).

## Why

Files sync through Git and Syncthing, so a torn write would be copied to every machine. Rename within one directory is atomic on the platforms we ship, so the reader sees a whole file. Indexing is lazier than writing on purpose: search may lag, the file may not.

## Tests

`write_atomic` and the save command have Rust tests in [notes.rs](../../../src-tauri/src/commands/notes.rs); debounce and failure behaviour in [noteBuffers.test.ts](../../../src/store/noteBuffers.test.ts). Run: `cargo test` in `src-tauri/`, `npm test`.
