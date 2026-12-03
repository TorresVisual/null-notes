# Bases and note properties views

## Summary

A `.base` file shows your notes as a table, list, cards, kanban board or map, filtered and sorted by their properties (status, due date, course). You can edit a property from the view: type in a table cell, or drag a card between kanban columns. The same file format opens in Obsidian. A note's own properties are edited in a block above its text.

## Where

- [bases.rs](../../../src-tauri/src/commands/bases.rs): the row query and the guarded property write.
- [baseFile.ts](../../../src/lib/baseFile.ts), [baseExpr.ts](../../../src/lib/baseExpr.ts), [baseFunctions.ts](../../../src/lib/baseFunctions.ts), [baseQuery.ts](../../../src/lib/baseQuery.ts): parse, evaluate, sort and group.
- [BasePane.tsx](../../../src/components/BasePane.tsx), [src/components/base/TableView.tsx](../../../src/components/base/TableView.tsx) and its siblings: the five layouts and the toolbar.
- [PropertiesBlock.tsx](../../../src/components/PropertiesBlock.tsx): the properties block above a note.
- Property storage rules: [note-properties.md](../storage/note-properties.md).

## How it works

Rust returns one row per note (path, properties, file metadata, tags, links, backlinks). One TypeScript evaluator applies the base's filters, formulas, sort and group. A view write calls `write_note_property`, which re-reads the file and refuses with `STALE:` if the stored value no longer matches what the view showed. An open note with unsaved edits then gets the normal conflict bar. The properties block edits the open buffer instead, so it saves through the usual path.

## Invariants and gotchas

- A property edit is a surgical edit of the frontmatter text. Comments, key order, quoting and unknown keys survive. Malformed frontmatter is shown read-only and never rewritten.
- The formula function list is fixed in code. Adding to it is a deliberate change, or it grows into a query language.
- A key or function the app does not implement is preserved on save. A view that needs one shows an "unsupported" marker instead of dropping rows.
- `.base` files travel through the canvas plumbing: `WorkspaceTree.canvases` holds both, classified by extension.
- Map tiles are the only automatic network request. The tile URL is a setting and the CSP allows only the raster host.
- Desktop only. `.base` files stay out of search, the graph and backlinks. Links to a `.base` resolve so `![[X.base]]` embeds work.
- Undo is note history plus a toast that reverses one write for about 8 seconds, and it refuses if the note changed since.

## Why

Browsing by folder, tag or task could not show per-note fields, which is what a table or board is for. This reversed two closed decisions: the frontmatter deferral (Bases is the concrete consumer it asked for) and the "no Dataview-lite" ruling (Bases is a fixed filter and formula vocabulary in its own file, not a language inside note text). One TypeScript evaluator was chosen over a Rust expression engine so there is one set of semantics; the ceiling is tens of thousands of notes, then filter in SQL. Obsidian's syntax was chosen so a vault opens in both apps. Bulk edit, column summaries and per-view undo stacks were left out.

Sources: [bases-design.md](../../specs/bases-design.md), [bases.md](../../plans/bases.md).

## Tests

- `npx vitest run src/lib/baseExpr.test.ts src/lib/baseQuery.test.ts src/lib/baseFile.test.ts src/components/BasePane.test.tsx`.
- `cargo test bases` from `src-tauri/`. The round-trip tests on comments and key order are mandatory.
- [bases.e2e.ts](../../../e2e/specs/bases.e2e.ts) drives the compiled app.
