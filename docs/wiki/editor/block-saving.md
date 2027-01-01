# Block-by-block saving

## Summary

Editing one paragraph changes only that paragraph in the `.md` file. Everything you did not touch (odd spacing, hand-written tables, comments) stays byte for byte as it was. If the editor cannot save a note safely, it says so and writes nothing.

## Where

- [noteSaving.ts](../../../src/editor/noteSaving.ts): the one path from an edit to the new note text; `refuseRewrite`.
- [blockSource.ts](../../../src/editor/blockSource.ts): `blockSaver` keeps each block's source and re-serialises changed ones.
- [blockMap.ts](../../../src/editor/blockMap.ts): reads the source into top-level blocks and single list items.
- [useNoteSaving.ts](../../../src/hooks/useNoteSaving.ts): `lock` shows a large note before its blocks are read.
- [blockSourceHarness.ts](../../../src/editor/blockSourceHarness.ts): test helper.

## How it works

A block is a top-level block or one list item. On load, `blockSaver` maps each editor block to its lines of source. On an edit it re-serialises only blocks whose node changed and splices the result into the original text, keeping end-of-line style and link definitions that the serializer cannot write. `noteSaving` wraps this per editor: `textAfter` returns the new text or null, `holds` tells the watcher whether disk equals what we last reported, `load` resets after a reload from disk.

Whole-note rewrites (Format Note) are the only exception, and they call `allowRewrite` first.

The save itself, atomic write and the watcher live in [save path](../storage/index.md).

## Invariants and gotchas

- Never write `getMarkdown()` as the note: it rewrites every block.
- A note whose blocks cannot all be matched to the source is read-only in the rich editor: `lockBlocks(editor, null)` refuses every change but a reload, and a bar says to use the Source view.
- A command that rewrites blocks calls `refuseRewrite` first ([source-only blocks](source-only-blocks.md)).
- Empty paragraphs read identically, so identity checks treat them separately (`isEmptyParagraph`).
- Building the saver reads the whole note. A note over 50,000 characters is shown first and read in a task of its own (`useNoteSaving` `lock`); until then `holdBlocks` refuses every change. Put new text in the editor only together with `lock`.
- `blockMap.ts` reads each extension's Markdown rules once per editor (`snapshotOf`), because TipTap rebuilds `storage` and `options` on every access and the saver parses block by block. A rule therefore cannot depend on options changed after the editor was created.

## Why

Round-tripping the whole document through ProseMirror silently reformatted notes, which for files that sync through Git means noisy diffs and, for unsupported syntax, lost content. Keeping source for untouched blocks makes the editor's fidelity limits irrelevant until you edit that exact block. Rejected: making the serializer perfect, which cannot cover Markdown the schema has no node for.

## Tests

[blockSource.test.ts](../../../src/editor/blockSource.test.ts), [blockSource.corpus.test.ts](../../../src/editor/blockSource.corpus.test.ts) (set `NULL_NOTES_MD_CORPUS=<dir>` for a corpus check), [deferredLock.test.tsx](../../../src/editor/deferredLock.test.tsx), [markdownIdempotence.test.ts](../../../src/editor/extensions/markdownIdempotence.test.ts). Run: `npm test`.
