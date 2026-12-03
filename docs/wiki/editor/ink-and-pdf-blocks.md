# Ink and PDF page blocks in the editor

## Summary

A drawing appears in the note as an inline preview; click it to draw or open the full-screen editor. An imported PDF page appears as a page block you can draw over.

## Where

- [InkBlock.ts](../../../src/editor/extensions/InkBlock.ts), [InkBlockView.tsx](../../../src/editor/extensions/InkBlockView.tsx), [InkPreview.tsx](../../../src/editor/extensions/InkPreview.tsx).
- [PdfPageBlock.tsx](../../../src/editor/extensions/PdfPageBlock.tsx).

## How it works

These nodes are the editor's side only: they store a path into the note's sidecar (`Note.ink/`, `Note.pdf/`) and render a preview. Drawing, camera, toolbar and SVG serialisation belong to the [ink area](../ink/index.md); the PDF pipeline is [PDF import](../pdf-import/index.md). The editor toolbar swaps to ink tools while a canvas is active ([toolbar](toolbar-and-slash.md)).

## Invariants and gotchas

- Sidecar paths contain spaces; the Markdown must URL-encode them, the in-memory attribute holds the raw path.
- Sidecars sit inside the workspace so drawings travel with the note.
- Preview scaling is its own tested concern (`inkPreviewScale`).
- `useInkStore.activeCanvasId` is one global slot, so two editor groups on one note can interrupt an ink edit ([groups](editor-groups.md)).

## Why

A note whose drawings did not travel with it is broken, so sidecars live in the workspace. The editor keeps only a reference, so large drawings never enter the Markdown.

## Tests

[inkBlockMount.test.tsx](../../../src/editor/extensions/inkBlockMount.test.tsx), [inkBlockFence.test.ts](../../../src/editor/extensions/inkBlockFence.test.ts), [inkPreviewScale.test.ts](../../../src/editor/extensions/inkPreviewScale.test.ts), [pdfPageBlockInk.test.tsx](../../../src/editor/extensions/pdfPageBlockInk.test.tsx). Run: `npm test`.
