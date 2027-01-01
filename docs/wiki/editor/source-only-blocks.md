# Source-only blocks

## Summary

Some Markdown the rich editor cannot rewrite without losing something. Those blocks are shown, but locked, with no visible marker (`data-source-only` is on the element, unstyled). Switch to Source to change them.

## Where

- [SourceOnly.ts](../../../src/editor/extensions/SourceOnly.ts): the plugin, `lockBlocks`, `touchesLocked`, `SOURCE_ONLY_RELOAD`.
- [noteSaving.ts](../../../src/editor/noteSaving.ts): `lock` marks blocks after load; `refuseRewrite`.
- [blockSource.ts](../../../src/editor/blockSource.ts): `sourceOnly()` decides which blocks qualify.

## How it works

While a large note waits for its blocks to be read, `holdBlocks` refuses every change but a reload ([block saving](block-saving.md)). After a note loads, the block saver reports the blocks whose re-serialisation would differ from their source. `lockBlocks` stores them in plugin state as a set of nodes. A transaction that would change a locked node is filtered out. `follow` keeps the set correct as the document changes: a locked block rebuilt in place by Enter at its end, or pasted whole, stays locked; text that merely looks like one does not.

## Invariants and gotchas

- Loading text from disk with `setContent` must set the `SOURCE_ONLY_RELOAD` meta, or the load is refused.
- History (undo/redo) transactions are exempt so undo cannot get stuck.
- Commands that rewrite blocks or the whole note call `refuseRewrite` first; one that forgets it can corrupt a locked block.
- Empty paragraphs all compare equal, so only the block itself counts.

## Why

The alternative was to accept the loss, or to refuse to open such notes in the rich editor. Locking is local: the rest of the note stays editable, and the file is never altered behind the user's back. See [block saving](block-saving.md).

## Tests

[sourceOnly.test.ts](../../../src/editor/sourceOnly.test.ts). Run: `npm test`.
