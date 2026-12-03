# Erasers

## Summary

Two erasers: one rubs out only the part you pass over, the other removes whole strokes you touch. A ring shows exactly how much will go.

## Where

- [pointEraser.ts](../../../src/ink/pointEraser.ts): splitting strokes.
- [hitTest.ts](../../../src/ink/hitTest.ts): `hitTestShape`, `pointToSegmentDistance`.
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): the eraser branch.
- [ToolFlyout.tsx](../../../src/ink/ToolFlyout.tsx): mode and size controls.

## How it works

Point mode drops the points inside the eraser radius and turns each surviving run into its own stroke; stroke mode deletes any stroke it touches. Shapes are always erased whole. The mode and size are remembered in the store ([pens](pens.md)). The pen's eraser end erases without switching tool. Size is a diameter in page units, so the ring equals what is taken.

## Invariants and gotchas

- Fragments after the first get fresh ids; a derived id would collide the second time the same stroke is cut.
- A whole erase gesture is one undo entry and one write.
- Eraser size is independent of pen size; the slider follows whichever tool is in hand.
- A circle is tested as an ellipse ring, a rectangle by its four edges.
- Shapes were once unerasable, and committed shapes were not painted on the live canvas until the first redraw; keep `redrawCanvas` iterating `inkData.shapes`.

## Why

Point is the default because it cannot take work you meant to keep. Stroke mode stays as the faster way to scratch out a word. Segment erasing was first deferred, then built, as a choice rather than a replacement.

## Tests

[pointEraser.test.ts](../../../src/ink/pointEraser.test.ts), [hitTest.test.ts](../../../src/ink/hitTest.test.ts). Run: `npm test`.
