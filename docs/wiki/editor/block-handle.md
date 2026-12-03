# Block handle

## Summary

Hover a block and a grip appears in the left margin. Click it to select the block and open a Delete / Duplicate menu, drag it to reorder, shift-click to select a range of blocks and delete them together.

## Where

- [BlockHandle.tsx](../../../src/editor/extensions/BlockHandle.tsx): the grip, menu and drag handle.
- `NodeRange` from `@tiptap/extension-node-range`, added in [extensions/index.ts](../../../src/editor/extensions/index.ts).
- [BlockHandle.test.ts](../../../src/editor/extensions/BlockHandle.test.ts).
- Handle and menu styles are in `src/index.css`.

## How it works

`@tiptap/extension-drag-handle-react` renders the grip outside the ProseMirror tree, so no node view needed changes. `onNodeChange` reports the block under the pointer. Clicking calls `setNodeSelection`; the selected block gets the accent wash. Delete moves the cursor to a sensible neighbour; Duplicate inserts a copy after the original and selects it. A shift-click extends a `NodeRange` selection, which Delete removes in one transaction and drag moves as a group. A completed drag is one transaction, so one undo step.

## Invariants and gotchas

- Drag targets are top-level siblings only (`nested: false`): nothing drops into a callout, list item or table cell.
- A range menu offers Delete only; Duplicate shows for a single block.
- Pointer-driven only. Arrow keys into a node and Backspace still work and are untouched.
- Drag/drop is verified by hand, not by simulated pointer tests.

## Why

Atoms and complex blocks (divider, callout, block maths) were hard to select without knowing ProseMirror's node-selection mechanics. A Notion-style grip makes every block reachable. Official TipTap extensions were chosen over custom drag code; the delete and duplicate logic is adapted from TipTap's MIT sources rather than added as packages. The same pass made block maths editable in place ([maths](math.md)), closing a gap the earlier slash-menu work had deferred.

## Tests

[BlockHandle.test.ts](../../../src/editor/extensions/BlockHandle.test.ts). Run: `npm test`.

Absorbed: `block-handle-system` spec and plan, and `editor-feel` (slash entries for block maths, table, info and important callouts; see [toolbar and slash menu](toolbar-and-slash.md)).
