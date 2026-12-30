# Tables

## Summary

Tables have a soft grid look and Notion-style editing: drag a row or column grip to reorder, or use the grip menu to move, duplicate or sort. They save as plain GitHub-flavoured Markdown.

## Where

- [TableControls.tsx](../../../src/editor/extensions/TableControls.tsx): DOM overlay with the grips and menus.
- [tableOps.ts](../../../src/editor/extensions/tableOps.ts), [tableDrag.ts](../../../src/editor/extensions/tableDrag.ts): move, duplicate, sort, drag.
- [TableMarkdown.ts](../../../src/editor/extensions/TableMarkdown.ts): GFM parse and serialise.
- Table styles: plain CSS in `src/index.css`.

## How it works

Row and column operations are single transactions, so one undo restores them. Sort is stable; numeric when every non-empty cell in the column parses as a number, otherwise case-insensitive text; empty cells last in both directions; the header row never moves. Alignment is stored on cells, so it travels with a moved or duplicated column. Duplicate puts the copy directly after the original.

## Invariants and gotchas

- GFM only: each cell holds one paragraph, and there are no widths, colours, merges or headerless tables, because the file could not hold them.
- A `|` inside a cell's maths is written as `\vert`. `\|` was rejected: the inline-maths parser reads raw source before escapes, so it came back as `‖`.
- The header row is mandatory in GFM, so there is no header toggle.
- Keep the overlay design; do not rewrite controls as a React node view.
- A table's controls are rebuilt only when its node changes, because rebuilding forces a layout per table. So a handler reads the table's position when it runs, never at build time.

## Why

Tables were the weakest block: the look did not match the app and controls covered only insert, delete and align. Approach chosen: restyle plus GFM-safe interactions with no new saved state. Deferred: widths and colours in a trailing HTML comment, which needs its own design. Rejected: a React node view rewrite, which touches every table test and shows nothing new.

## Tests

[TableControls.test.tsx](../../../src/editor/extensions/TableControls.test.tsx), [TableMarkdown.test.ts](../../../src/editor/extensions/TableMarkdown.test.ts), [tableOps.test.ts](../../../src/editor/extensions/tableOps.test.ts). Run: `npm test`.

Absorbed: `table-improvements` spec.
