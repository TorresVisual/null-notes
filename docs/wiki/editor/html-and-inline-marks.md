# HTML passthrough and inline marks

## Summary

Markdown notes often contain raw HTML. The editor keeps it: unknown blocks and inline tags render and survive saving unchanged. Extra inline formatting (underline, sub/superscript, highlight, keyboard keys, coloured spans) and paragraph alignment also round-trip as HTML.

## Where

- [HTMLBlock.tsx](../../../src/editor/extensions/HTMLBlock.tsx), [HTMLInline.tsx](../../../src/editor/extensions/HTMLInline.tsx), [DivBlock.ts](../../../src/editor/extensions/DivBlock.ts), [HtmlComment.ts](../../../src/editor/extensions/HtmlComment.ts), [htmlAttr.ts](../../../src/lib/htmlAttr.ts).
- [Underline.ts](../../../src/editor/extensions/Underline.ts), [Subscript.ts](../../../src/editor/extensions/Subscript.ts), [Superscript.ts](../../../src/editor/extensions/Superscript.ts), [Highlight.ts](../../../src/editor/extensions/Highlight.ts), [Kbd.ts](../../../src/editor/extensions/Kbd.ts), [SpanStyle.ts](../../../src/editor/extensions/SpanStyle.ts), [TextAlignment.ts](../../../src/editor/extensions/TextAlignment.ts).

## How it works

`HTMLBlock` and `HTMLInline` hold elements TipTap's schema lacks (SVG, MathML, media, sections) as opaque nodes rendered from their source. Marks with no Markdown form are written as HTML tags (`<u>`, `<sub>`, `<kbd>`, styled `<span>`). `TextAlignment` adds an `align` attribute to the existing paragraph and heading nodes rather than a new node. `HtmlComment` rewrites block comments into invisible elements the DOM parser keeps. Code is allowed to combine with these marks: the stock Code mark excluded all others, which dropped a link or bold around code.

## Invariants and gotchas

- Attribute values must be encoded (`encodeAttr`) when written back.
- HTML tags inside backticks would be literal, so marks that save as tags must not land inside code.
- Inline comments are not kept; only block-level ones.
- Provenance: `<!--src:lecturer-->`, `<!--src:me-->` or `<!--src:ai-->` above a block marks whose words it holds (unmarked is unlabelled). It is an ordinary `HtmlComment` block, so block-by-block saving keeps it; `HtmlComment` decorates the next block with `data-source`, drawn as a coloured left border in `index.css`.
- Review-card state in `<!-- sr … -->` comments rides on `HtmlComment`/`SrState`; see [study](../study/index.md).

## Why

Notes arrive from other tools and PDF conversion; losing HTML on first save would be silent corruption. Opaque nodes preserve what the editor cannot model, and [block saving](block-saving.md) leaves untouched ones byte for byte.

## Tests

[htmlFeatures.test.ts](../../../src/editor/extensions/htmlFeatures.test.ts), [SpanStyle.test.ts](../../../src/editor/extensions/SpanStyle.test.ts), [DivBlock.test.ts](../../../src/editor/extensions/DivBlock.test.ts). Run: `npm test`.
