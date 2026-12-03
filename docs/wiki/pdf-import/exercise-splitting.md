# Exercise splitting and the solution scaffold

## Summary

**Split Into Tasks** (slash menu and File menu) turns a converted exercise sheet into `## Task N` sections, each with a `### Solution` heading and a blank handwriting canvas under it. **Add Next Task** appends one more. Neither runs on import; you ask.

## Where

- [exercises.rs](../../../src-tauri/src/exercises.rs): `split_into_tasks(markdown)`. Top level on purpose, not under `pdf/`.
- [commands/notes.rs](../../../src-tauri/src/commands/notes.rs): the Tauri command, taking and returning Markdown.
- [splitIntoTasks.ts](../../../src/editor/splitIntoTasks.ts), [SlashCommands.tsx](../../../src/editor/extensions/SlashCommands.tsx), [NoteEditor.tsx](../../../src/editor/NoteEditor.tsx): split, add-next, confirmation.

## How it works

One scan per document picks a splitter. **Keyword** (`Aufgabe`, `Beispiel`, `Exercise`, `Task`, `Problem` plus a number at a block start) wins if it matches twice or more. Otherwise **top-level ordered items**: the longest run of integers from 1 if intact, else every top-level ordered item, dropping a leading label of two words or fewer (`12. Übungsblatt`).

Each exercise becomes `## Task <source number>` (so `Beispiel 9.2` is Task 9.2), its verbatim content, then `### Solution` with an empty ink block (400px, grows as you draw) whose SVG is written to `NoteName.ink/` before the document is rewritten. Add Next Task is an editor command counting from the open buffer.

## Invariants and gotchas

- Never trust the written numbers. A list's numbers are ignored after the first, so the editor's round trip renumbers `1.` to `13.`; a block between items restarts a list. Requiring a run from 1 once made Split silently do nothing on a real sheet.
- Indented items are never exercises; layout already decided depth.
- A non-empty solution is left alone, so a second run cannot bury handwriting.
- The transform only inserts headings and blank lines. No path drops or rewrites exercise text, and no match means the note is unchanged and says so.
- It takes Markdown, not a path, because the open buffer may hold unsaved edits ([save path](../storage/index.md)).
- Excluded from embeds (`LEFT_OUT_OF_EMBED`).
- Not done: sub-part scaffolds, re-parsing after the run, split-pane editing.

## Why

Solutions to maths sheets are handwritten, so an empty heading is the easy half; the canvas is the point. Splitting at import was tried and removed: it asserts what the document is, and a lecture script or finished problem set would be rewritten. Nothing is remembered, since "always split" is the automatic behaviour again. The ordered-item fallback accepts one spurious task over none.

## Tests

[exercises.rs](../../../src-tauri/src/exercises.rs) over the corpus shapes (a test that import adds no `## Task`), [splitIntoTasks.test.ts](../../../src/editor/splitIntoTasks.test.ts), [splitRoundTrip.test.ts](../../../src/editor/extensions/splitRoundTrip.test.ts), [addNextTask.test.ts](../../../src/editor/extensions/addNextTask.test.ts). Run: `cargo test`, `npm test`.
