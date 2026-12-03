# Ruler

## Summary

An on-screen straightedge. Position it with a finger, then draw along it with the pen and the line comes out straight.

## Where

- [ruler.ts](../../../src/ink/ruler.ts): geometry, `RULER_BAND`, `SNAP_DISTANCE`.
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): grab, snap.
- [DrawRibbon.tsx](../../../src/ink/DrawRibbon.tsx): the toggle.

## How it works

Drag the middle to slide it, either end to swing it about its centre. Landing on the band grabs it whatever tool is active. Snapping is decided once, from where a stroke began, then points project onto the line, extended past the ends.

## Invariants and gotchas

- The band you grab and the margin that snaps differ on purpose; a pen on the band moves the ruler, so equal sizes would leave nowhere to draw against it.
- A finger on the ruler neither scrolls nor counts towards a pinch.
- The pen's eraser end is the exception to grabbing, so you can rub out a ruled line.
- Judging snap per point would let a line drift on and off the edge.
- The ruler is never serialised and costs no undo entry.

## Why

It copies paper: one hand holds, one writes. Touch already meant everything that is not ink.

## Tests

[ruler.test.ts](../../../src/ink/ruler.test.ts). Run: `npm test`.
