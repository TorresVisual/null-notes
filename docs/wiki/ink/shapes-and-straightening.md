# Shapes and line straightening

## Summary

Pick line, circle, rectangle or arrow and drag to place it with a live ghost. A pen stroke that is nearly straight turns into a clean line when you lift.

## Where

- [shapePreview.ts](../../../src/ink/shapePreview.ts): canvas drawing of a shape.
- [svgSerialiser.ts](../../../src/ink/svgSerialiser.ts): `shapeToElement`.
- [lineRecognition.ts](../../../src/ink/lineRecognition/lineRecognition.ts), [lineFitting.ts](../../../src/ink/lineRecognition/lineFitting.ts), [preprocess.ts](../../../src/ink/lineRecognition/preprocess.ts).

## How it works

While dragging, the end point is tracked and `redrawCanvas` draws the shape with `drawShapePreview`; the stroke buffer stays empty. On release the shape joins `inkData.shapes`. For freehand, `recognizeLine` resamples the stroke, fits a line by orthogonal least squares and accepts it by RMS and 95th-percentile error. On release a match is saved as a `line` shape (keeping a highlighter's opacity).

## Invariants and gotchas

- `shapePreview` mirrors `shapeToElement` per kind; change both together.
- Clear `currentStroke` after a shape commit, or leftover points corrupt the next freehand stroke.
- Recognition is pure and never edits the stroke; the caller decides what to draw.
- Hysteresis: the RMS limit widens once a line shows (`enterRms` to `exitRms`) so it does not flicker.
- The thresholds are experimental starting values in `DEFAULT_LINE_CONFIG`.

## Why

Arrows once rendered as ellipses, shape drags showed an ink preview, and shapes never painted on the live canvas. Fixing these made shapes trustworthy. Recognition lives in its own pure module so it can be tuned without touching input code.

## Tests

[shapePreview.test.ts](../../../src/ink/shapePreview.test.ts), [lineRecognition.test.ts](../../../src/ink/lineRecognition/lineRecognition.test.ts), [svgSerialiser.test.ts](../../../src/ink/svgSerialiser.test.ts). Run: `npm test`.
