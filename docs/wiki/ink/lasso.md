# Lasso selection

## Summary

Draw a loop around ink to select it, drag it to move it, or press Delete to remove it.

## Where

- [lasso.ts](../../../src/ink/lasso.ts): `Selection`, point-in-polygon, containment.
- [SelectionOverlay.tsx](../../../src/ink/SelectionOverlay.tsx): the marquee.
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): select, move, delete.

## How it works

A stroke is selected when its points lie inside the loop (ray casting, so concave loops work). A shape is selected when its corners are inside. Dragging from inside the marquee moves the selection, so no separate move tool exists.

## Invariants and gotchas

- Selection is containment, not intersection; clipping the tail of a word leaves it in place.
- A move is one undo entry and one file write.
- The marquee is never serialised and costs no undo entry.
- Shapes do not reuse `hitTest.ts`: that answers "is the pen touching this?", which is the eraser's question.
- Delete and Backspace act on the selection only while the canvas is active.

## Why

Containment is predictable and cheap. Moving by dragging avoided a second tool.

## Tests

[lasso.test.ts](../../../src/ink/lasso.test.ts), [inkLasso.test.tsx](../../../src/ink/inkLasso.test.tsx). Run: `npm test`.
