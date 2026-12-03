# Pen feel and input

## Summary

Strokes follow the pen without visible lag, and you can draw with a mouse as well as a pen. Fingers never draw; they pan and zoom.

## Where

- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): pointer handling, `scheduleRedraw`, commit.
- [strokeOptions.ts](../../../src/ink/strokeOptions.ts): see [pens](pens.md).
- [InkCanvas.tsx](../../../src/ink/InkCanvas.tsx): touch, eraser cursor ring.

## How it works

Pen and mouse (primary button only) draw, for every tool; touch is reserved for pan, pinch and holding the ruler. Pointer moves use coalesced events. Live previews (freehand, shape, lasso) go through one `requestAnimationFrame` scheduler, so at most one repaint happens per frame. `pointerup` and `pointercancel` cancel a pending frame and paint at once.

Pressure is real: `simulatePressure` is off, and the captured pressure drives width. A one-point click is discarded, so stray mouse clicks leave nothing.

## Invariants and gotchas

- `isDrawingPointer` is the one place that decides which pointer types draw; a touch sequence must never commit a stroke.
- One gesture is one history entry and one sidecar write, however far the pen wanders.
- The eraser ring is shown for pen and mouse, not touch.
- The spec proposed a cached offscreen layer for committed ink and predicted points. Neither is in the code (no `getPredictedEvents`), and each move still repaints every item. Do not assume them; measure with a few thousand strokes first.
- Erase, lasso-move and text-drag mutate the ink on every move, so they would invalidate any cache anyway.

## Why

The pen-feel work found that every pointer move cleared and re-ran perfect-freehand for every stroke, and that a pen's pressure was thrown away. Frame batching and real pressure were the cheap, safe wins. A new renderer (WebGL) and a pressure-curve editor were ruled out as out of scope.

## Tests

[inkPenFeel.test.tsx](../../../src/ink/inkPenFeel.test.tsx), [useInkCanvas.test.ts](../../../src/ink/useInkCanvas.test.ts). Run: `npm test`.
