# Drawing on PDF pages

## Summary

An imported PDF page shows in the note with your annotations on top. Click it to open the full-screen editor with the page behind your pen.

## Where

- [PdfPageBlock.tsx](../../../src/editor/extensions/PdfPageBlock.tsx): the page image and overlay.
- [InkEditorOverlay.tsx](../../../src/ink/InkEditorOverlay.tsx): `InkBackdrop`.
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): backdrop and fixed extent.

## How it works

The block shows the page image with the drawing as a read-only transparent SVG on top. The editor takes an optional backdrop (image data URL plus pixel size); the camera paints it under the ink. Ink stays in the page's native pixel space. The PDF pipeline itself is [PDF import](../pdf-import/index.md).

## Invariants and gotchas

- With a backdrop the extent is the page rectangle, not recomputed from the ink, so the overlay stays aligned with the image.
- Ink outside the page stays in the file and is clipped in the preview.
- Stored coordinates are the page's pixels; never rescale them.

## Why

Inline drawing was removed, so PDF pages moved to the shared editor instead of keeping a second canvas. A fixed page extent was the simple way to keep ink lined up with the picture.

## Tests

[pdfPageBlockInk.test.tsx](../../../src/editor/extensions/pdfPageBlockInk.test.tsx), [pdfPageBlockInkSrc.test.ts](../../../src/editor/extensions/pdfPageBlockInkSrc.test.ts), [inkEditorOverlay.test.tsx](../../../src/ink/inkEditorOverlay.test.tsx). Run: `npm test`.
