# Maths

## Summary

`$x^2$` becomes an inline equation; a block equation is its own block. Click either to edit the LaTeX with a live KaTeX preview. A symbol palette and snippet menu help with input, and a copy button copies the source.

## Where

- [InlineMath.tsx](../../../src/editor/extensions/InlineMath.tsx), [BlockMath.tsx](../../../src/editor/extensions/BlockMath.tsx).
- [MathSnippetMenu.tsx](../../../src/editor/extensions/MathSnippetMenu.tsx), [MathCopyButton.tsx](../../../src/editor/extensions/MathCopyButton.tsx), [MathErrorOverlay.tsx](../../../src/editor/extensions/MathErrorOverlay.tsx), [SymbolPalette.tsx](../../../src/editor/extensions/SymbolPalette.tsx).
- [mathRender.ts](../../../src/lib/mathRender.ts), [mathSymbols.ts](../../../src/lib/mathSymbols.ts), [mathSnippets.ts](../../../src/lib/mathSnippets.ts), [mathInput.ts](../../../src/lib/mathInput.ts).

## How it works

Both are atom nodes with a `latex` attribute and a React view that holds draft state, renders KaTeX, and commits or cancels. Inline maths has an input rule on `$…$`. Block maths was once insert-only (delete and retype to change it); it now has the same edit workflow as inline, and `/block math` inserts an empty node instead of prompting.

## Invariants and gotchas

- A `|` in table-cell maths is saved as `\vert` ([tables](tables.md)).
- Maths is excluded from spellcheck and smart symbols.
- Leaving the symbol palette must not commit an equation that still has focus (`commitUnlessFocusLeaves`).
- Maths between list items has its own round-trip test; it is a known fragile spot.

## Why

Atoms keep LaTeX out of ProseMirror's text model, so it round-trips untouched. In-place block editing was deferred in the editor-feel pass as "a larger project" and delivered with the [block handle](block-handle.md) work for parity with inline.

## Tests

[InlineMath.test.tsx](../../../src/editor/extensions/InlineMath.test.tsx), [BlockMath.test.tsx](../../../src/editor/extensions/BlockMath.test.tsx), [inlineMath.test.ts](../../../src/editor/extensions/inlineMath.test.ts), [blockMathParsing.test.ts](../../../src/editor/extensions/blockMathParsing.test.ts), [mathBetweenListItems.test.ts](../../../src/editor/extensions/mathBetweenListItems.test.ts). Run: `npm test`.
