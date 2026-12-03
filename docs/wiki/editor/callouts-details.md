# Callouts, collapsible blocks and dividers

## Summary

Callouts are coloured boxes for notes, tips, warnings and numbered results like theorems. `<details>` blocks collapse. A divider is a horizontal rule. Headings and list items can be folded.

## Where

- [Callout.tsx](../../../src/editor/extensions/Callout.tsx), [calloutToFlashcard.ts](../../../src/lib/calloutToFlashcard.ts).
- [Details.tsx](../../../src/editor/extensions/Details.tsx), [Divider.ts](../../../src/editor/extensions/Divider.ts), [Folding.ts](../../../src/editor/extensions/Folding.ts), [collapseSelection.ts](../../../src/editor/extensions/collapseSelection.ts).

## How it works

`Callout` supports six types (note, tip, warning, danger, info, important) plus numbered theorem-style types that [cross-references](wiki-links.md) resolve. Open/closed state of a callout or `<details>` is presentation only: plain React state, never an attribute, so folding never changes the file. `Folding` hides content with a `fold-hidden` node decoration; the document and undo history are untouched. If the selection would sit inside hidden content, `moveSelectionOutOf` moves it out.

## Invariants and gotchas

- Fold state is never saved; it must not dirty the note.
- All six callout types need slash-menu entries ([toolbar](toolbar-and-slash.md)).
- Dividers inside lists have their own tests (`dividerList`, `dividerNestedList`).
- Callouts feed review cards, so changing the markup affects [study](../study/index.md).

## Why

Callouts follow the Obsidian syntax students already know and degrade to a blockquote elsewhere. View-only folding keeps the `.md` identical on disk, which matters for synced notes.

## Tests

[Callout.test.tsx](../../../src/editor/extensions/Callout.test.tsx), [Details.test.tsx](../../../src/editor/extensions/Details.test.tsx), [Folding.test.ts](../../../src/editor/extensions/Folding.test.ts), [dividerList.test.ts](../../../src/editor/extensions/dividerList.test.ts). Run: `npm test`.
