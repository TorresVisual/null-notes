# Find, focus mode and search jumps

## Summary

Ctrl+F searches and replaces across the whole note; inside a code block it searches only that block. Focus mode (Ctrl+Shift+F) dims every block except the one with the caret. Opening a note from a search result flashes the match.

## Where

- [FindReplace.ts](../../../src/editor/extensions/FindReplace.ts), [CodeBlockSearch.ts](../../../src/editor/extensions/CodeBlockSearch.ts).
- [FocusMode.ts](../../../src/editor/extensions/FocusMode.ts).
- [SearchJumpHighlight.ts](../../../src/editor/extensions/SearchJumpHighlight.ts), [pendingHighlight.ts](../../../src/lib/pendingHighlight.ts).

## How it works

All three are decoration plugins: they mark the document without changing it. `FindReplace` claims Ctrl+F for the note; a focused code block's own search wins inside it, so WebView2's native find dialog never opens. `FocusMode` reads `useFocusModeStore` and dims direct children of the document other than the one holding the caret. `SearchJumpHighlight` flashes the range a search result points at, handed over through `pendingHighlight`.

## Invariants and gotchas

- Decorations only; none may alter the document or the saved text.
- Replace goes through normal transactions, so [source-only blocks](source-only-blocks.md) refuse it where it would touch them.
- Focus mode dims by top-level block, so a long list is one block.

## Why

A note-wide find is basic editor behaviour the WebView cannot provide inside a custom editor. Keeping code-block search separate stops a find in a long snippet from jumping around the note.

## Tests

[findReplace.test.ts](../../../src/editor/extensions/findReplace.test.ts), [codeBlockSearch.test.ts](../../../src/editor/extensions/codeBlockSearch.test.ts), [FocusMode.test.ts](../../../src/editor/extensions/FocusMode.test.ts), [SearchJumpHighlight.test.ts](../../../src/editor/extensions/SearchJumpHighlight.test.ts). Run: `npm test`.
