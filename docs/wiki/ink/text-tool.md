# Text labels

## Summary

Type a label anywhere on the drawing. Drag it to move it; Escape discards one you have not placed.

## Where

- [textRender.ts](../../../src/ink/textRender.ts), [textBounds.ts](../../../src/ink/textBounds.ts).
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): placing, editing, dragging.
- [ink.ts](../../../src/store/ink.ts): `textSize`.

## How it works

A `TextItem` has a top-left point, text, colour and a font size frozen from the toolbar's text size at creation. The canvas draws it with a top baseline, so the stored `(x, y)` is the top-left corner for hit-testing, dragging and the editing textarea alike. The textarea is positioned from the camera ([camera](camera.md)).

## Invariants and gotchas

- Text size is independent of pen width: a comfortable line and a legible font are different scales.
- Escape discards a fresh item; the overlay's own Escape must not also close ([full-screen editor](fullscreen-editor.md)).
- Text is saved as `<text>` and goes through the same sanitiser as the rest of the sidecar.
- A pending text edit is not an undo entry until committed.

## Why

Labels cover diagrams and equations without a recognition engine; ink-to-text was ruled out for accuracy and dependency weight.

## Tests

[inkTextTool.test.tsx](../../../src/ink/inkTextTool.test.tsx), [textRender.test.ts](../../../src/ink/textRender.test.ts), [textBounds.test.ts](../../../src/ink/textBounds.test.ts). Run: `npm test`.
