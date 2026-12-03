# Full-screen ink editor

## Summary

Clicking a drawing in a note (or inserting a new one) opens a full-window drawing surface. Done or Escape closes it, and the drawing in the note updates.

## Where

- [InkEditorOverlay.tsx](../../../src/ink/InkEditorOverlay.tsx): the portal, Done, Escape, keyboard.
- [InkCanvas.tsx](../../../src/ink/InkCanvas.tsx), [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): the surface and its logic.
- [insertInk.ts](../../../src/editor/toolbar/insertInk.ts): inserts a block and dispatches `ink:auto-open`.
- [activeCanvas.test.tsx](../../../src/ink/activeCanvas.test.tsx) covers the active-canvas handle.

## How it works

The overlay is a `createPortal` to `document.body` that wraps `InkCanvas` and registers it as the active canvas on mount, so undo, redo, ruler and zoom work at once. `InkCanvas` writes the sidecar as each gesture commits, so closing saves nothing; it only reports back through `onSaved`, which the block uses to refresh its preview. Closing unmounts the canvas, so undo history and camera reset on every open; only the strokes persist.

## Invariants and gotchas

- The note editor stays mounted behind the overlay. The overlay takes focus, handles Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y itself and stops those keydowns, or undo would edit the note.
- Escape closes only if the canvas's text editor did not already handle it (`defaultPrevented`, bubble phase).
- Writes are fire-and-forget, so re-reading "on close" can lag the last stroke; use `onSaved`.
- Android Back is not handled; Done works.
- Ink is saved in the sidecar, never the Markdown ([drawing format](drawing-format.md)).

## Why

Drawing inside a fixed box at 1:1 scale failed lecture notes: you stop at the bottom edge. All drawing moved full-screen and the note keeps a preview ([inline preview](inline-preview.md)). A freeform 2D canvas mixing ink and text was rejected because Markdown has no honest representation for it.

## Tests

[inkEditorOverlay.test.tsx](../../../src/ink/inkEditorOverlay.test.tsx), [inkBlockMount.test.tsx](../../../src/editor/extensions/inkBlockMount.test.tsx), [ink-fullscreen-editor.e2e.ts](../../../e2e/specs/ink-fullscreen-editor.e2e.ts). Unit: `npm test`; e2e: `npm run test:e2e`.
