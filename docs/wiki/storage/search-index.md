# Search index (index.db)

## Summary

Search, tags, backlinks, task lists and flashcard schedules come from a small database the app keeps for each computer. If it is lost or out of date, the app rebuilds it from your notes; nothing is lost.

## Where

- [db/schema.rs](../../../src-tauri/src/db/schema.rs): tables (`notes`, `notes_fts`, `note_tags`, `note_links`, `note_code_links`, `note_tasks`, `review_cards`, `note_properties`).
- [db/notes.rs](../../../src-tauri/src/db/notes.rs): index, remove, rename and query functions.
- [fts_query.rs](../../../src-tauri/src/db/fts_query.rs): user text into a safe FTS5 query.
- [notes.rs](../../../src-tauri/src/commands/notes.rs): `index_note_at`, `scan_workspace`, `reindex_from_disk`, `forget_note`, the extractors.

## How it works

`index.db` lives in the OS app-data dir ([storage boundary](storage-boundary.md)). `index_note_at` reads a note's text and replaces its rows: full text, tags (`#word`, code spans stripped), wiki-link targets, code links, tasks, cards and [properties](note-properties.md). It runs from `reindex_note` after a save, from `create_note`, and from `reindex_from_disk` when a file changed outside the app.

`scan_workspace` walks the folder when a workspace opens. It lists what the tree shows, indexes notes it has not seen and deletes index rows it did not see (deleted or moved while the app was closed, or under an excluded directory like `node_modules`). Schema upgrades add columns idempotently on startup.

## Invariants and gotchas

- `save_note` never touches the database; only reindex does ([save path](save-path.md)).
- The index is rebuildable: never put the only copy of anything in it.
- A stale row resurrects a folder in the tree, because folders are built from note paths. The scan removes unseen rows for that reason.
- Search text goes through `fts_query` so stray quotes and operators cannot make a bad FTS5 query. It has a fuzz target.
- Rename and folder rename update paths by prefix; trash calls `forget_note` / `remove_notes_under`.

## Why

Plain files need an index to give instant search and relational features (tags, backlinks) across thousands of notes. SQLite with FTS5 is one file with no server. Keeping it per machine avoids the unmergeable-binary problem; the cost is a rescan on a fresh machine.

## Tests

Rust tests in [db/notes.rs](../../../src-tauri/src/db/notes.rs) and [notes.rs](../../../src-tauri/src/commands/notes.rs); `cargo test --release perf_bench -- --ignored --nocapture` times a 2,000-note reindex and search (run before releases); `cargo +nightly fuzz run fts_query -- -max_total_time=60`.
