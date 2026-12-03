# Inline preview and canvas notes

## Summary

In a note, a drawing is a read-only picture cropped to its ink. Click it to edit. A canvas note is a note that starts with a drawing; solution headings can get a drawing under each.

## Where

- [InkBlock.ts](../../../src/editor/extensions/InkBlock.ts), [InkPreview.tsx](../../../src/editor/extensions/InkPreview.tsx): the block ([editor side](../editor/ink-and-pdf-blocks.md)).
- [InkSvg.tsx](../../../src/ink/InkSvg.tsx): sanitised SVG.
- [canvasNote.ts](../../../src/lib/canvasNote.ts), [solutionInk.ts](../../../src/lib/solutionInk.ts), [insertInk.ts](../../../src/editor/toolbar/insertInk.ts).

## How it works

The block renders the sidecar as sanitised SVG at a capped height, cropped to the ink bounds plus 40 units with a minimum size. An empty drawing shows a placeholder. Clicking, or the Edit button, opens the [full-screen editor](fullscreen-editor.md) when the editor is editable; otherwise the preview is inert. `onSaved` refreshes the preview. A canvas note is an ordinary `.md` with a heading and one `ink` block. Solution ink adds a drawing under each `### Solution`.

## Invariants and gotchas

- The `#ink=WxH,inline` fragment and the legacy fence `inline` flag are still parsed and written back untouched, but ignored by the view. Old notes load and older apps read them unchanged.
- No live canvas is mounted inline any more.
- The sidecar is a synced file: sanitise before injecting.
- Closing an editor with no drawing keeps the block and sidecar.
- A canvas note is not a separate document type, so title, search and links work as usual.

## Why

A fixed box at 1:1 scale was the wrong surface for handwriting; drawing moved into the full-screen editor and the note holds a preview, which keeps large strokes out of the Markdown. Keeping the old flag in the file avoided churn in synced notes. The first canvas-notes plan had a separate `InkPage` surface; reusing the ink block removed it.

## Tests

[inkBlockMount.test.tsx](../../../src/editor/extensions/inkBlockMount.test.tsx), [inkBlockFence.test.ts](../../../src/editor/extensions/inkBlockFence.test.ts), [inkPreviewScale.test.ts](../../../src/editor/extensions/inkPreviewScale.test.ts), [canvasNote.test.ts](../../../src/lib/canvasNote.test.ts), [solutionInk.test.ts](../../../src/lib/solutionInk.test.ts). Run: `npm test`.
