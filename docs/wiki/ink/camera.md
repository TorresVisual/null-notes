# Camera: pan and zoom

## Summary

The full-screen editor behaves like an infinite whiteboard. Zoom lands under the cursor or fingers, panning is free in every direction, and nothing jumps while you draw.

## Where

- [camera.ts](../../../src/ink/camera.ts): pure maths (`zoomAbout`, `panBy`, `fitCamera`, `screenToWorld`).
- [useCamera.ts](../../../src/hooks/useCamera.ts): wheel, pinch, keys, Space-drag.
- [zoom.ts](../../../src/ink/zoom.ts): wheel, pinch and key zoom steps.
- [useInkCanvas.ts](../../../src/ink/useInkCanvas.ts): the single `toInk()` pointer mapping and the paint.

## How it works

The view is `{ x, y, scale }`, with `screen = (world - (x, y)) * scale`. Zoom about a point finds the world point under it, clamps the scale to 0.1-8, and solves the offset so that point stays put. Plain wheel or two-finger scroll pans; Ctrl+wheel and pinch zoom; middle-drag, Space+drag and one-finger drag pan. On open the camera fits the ink at a scale capped at 1.

One canvas matches the window times `devicePixelRatio` and resizes only with the window. Each frame clears, applies the transform and paints strokes, shapes, text, selection and ruler, skipping items outside the viewport. The grid is painted from the camera.

## Invariants and gotchas

- `toInk()` is the only place a pointer position becomes ink coordinates.
- The camera is session state: not saved, reset on each open.
- Pan is unbounded; the old 8000-unit cap, growth steps and scroll compensation are gone.
- Mouse wheel deltas arrive in lines or pages on some browsers; `wheelPixels` normalises them.
- Large drawings repaint on each pan frame without a cache. Measure with thousands of strokes before adding one.

## Why

The scrolling page clamped at edges, so the point under the cursor drifted; every zoom resized and re-rasterised the canvas; growing left or up needed a hidden scroll jump. Two cheaper options were rejected: padding the scroll area (keeps the blur, steps and cap) and a CSS transform during the gesture (does not fix clamping). The stored coordinates and file format stayed as they were.

## Tests

[camera.test.ts](../../../src/ink/camera.test.ts), [zoom.test.ts](../../../src/ink/zoom.test.ts), [useCamera.test.tsx](../../../src/hooks/useCamera.test.tsx), [inkCamera.test.tsx](../../../src/ink/inkCamera.test.tsx), [ink-camera.e2e.ts](../../../e2e/specs/ink-camera.e2e.ts). Run: `npm test`.
