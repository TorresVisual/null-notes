# The storage boundary and sidecars

## Summary

Everything that is yours (notes, drawings, imported PDFs, images) sits in the workspace folder and travels with it. Everything that only helps this computer (search index, settings, logs, trash) stays in the app's own data folder and is not synced.

## Where

- [CLAUDE.md](../../../CLAUDE.md): the rule, in "The storage boundary".
- [assets.rs](../../../src-tauri/src/commands/assets.rs): `NoteName.assets/` naming and cleanup.
- [ink.rs](../../../src-tauri/src/commands/ink.rs), [diagrams.rs](../../../src-tauri/src/commands/diagrams.rs), [pdf.rs](../../../src-tauri/src/commands/pdf.rs): the other sidecars.
- [workspace.rs](../../../src-tauri/src/commands/workspace.rs): `.workspace.json` and the app-data files.
- [pathPrefix.ts](../../../src/lib/pathPrefix.ts): `sidecarDir`.

## How it works

**Inside the workspace** (merged across machines): `.md` notes; sidecar folders named after the note (`NoteName.ink/`, `.pdf/`, `.diagrams/`, `.assets/`); `Name.canvas` and `Name.base` files; `.bookmarks`; `.workspace.json` (UI state, gitignored).

**In the OS app-data dir** (this machine only): `index.db`, `settings.json`, `recent-workspaces.json`, `cli-token`, `logs/`, plus `trash/`, `versions/` and `errors.log`.

A note's sidecars move with it: rename, [trash](trash.md) and restore all handle the four suffixes together.

## Invariants and gotchas

- Pick the column before the file format. Anything inside the workspace is content other machines merge, so its format must survive merging (one JSON entry per line for `.bookmarks`, pretty-printed blocks for canvases).
- `index.db` is outside because a binary SQLite file cannot merge, and that is only safe because it is rebuildable. The two facts hold each other up.
- State that is neither note content nor rebuildable from it needs an ADR in `docs/adr/`.
- Sidecar names contain spaces. Encode a path only at the Markdown boundary; the in-memory attribute holds the raw path, because `encodeURI` is not idempotent on `%`.
- Canvases and bases share a stem with a same-named note but own none of its sidecars.

## Why

A note whose drawings or figures did not travel with it is a broken note, so sidecars live beside it. A merge of two binary indexes is meaningless, so the index is derived per machine. Trash, versions and the error log are recovery aids, not content: losing them loses only the safety net, and keeping dead data out of Git and Syncthing was an explicit goal.

## Tests

Sidecar handling is covered by the trash and rename tests in [trash.rs](../../../src-tauri/src/commands/trash.rs) and [notes.rs](../../../src-tauri/src/commands/notes.rs). Run: `cargo test`.
