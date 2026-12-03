# Pens, highlighter and pencil

## Summary

You pick from a row of pens: fine, broad, red, blue, a pencil and two highlighters. Clicking the active pen again lets you change its thickness and colour. The pens you set up are still there in the next note.

## Where

- [pens.ts](../../../src/ink/pens.ts): `DEFAULT_PENS`, load/save, `withPen`.
- [ink.ts](../../../src/store/ink.ts): `useInkStore`, the active tool and pen.
- [strokeOptions.ts](../../../src/ink/strokeOptions.ts): per-kind perfect-freehand options.
- [paintOrder.ts](../../../src/ink/paintOrder.ts), [PenGallery.tsx](../../../src/ink/PenGallery.tsx), [PenFlyout.tsx](../../../src/ink/PenFlyout.tsx).

## How it works

A pen is a saved colour, width and opacity. A highlighter is not a tool, only a wide, translucent pen; the pencil is a pen with low `thinning`. The colour and size controls edit the selected preset in place (`updateActivePen`). Each stroke copies its pen's values when drawn, so editing a preset never changes old strokes.

`strokeKind` derives the kind from stored fields: `opacity < 1` is a highlighter, `thinning <= 0.2` a pencil, anything else ink. `strokeOptions` turns that into smoothing and streamline values, with `simulatePressure: false` so real pen pressure drives width. The canvas and the SVG writer both call it, so they cannot drift apart.

## Invariants and gotchas

- Opacity is not editable in the flyout; it is part of a preset's identity.
- Presets persist to webview storage (`localStorage`), not `settings.json`. Every read and write goes through `pens.ts`, and an incomplete stored set falls back to the defaults.
- Highlighters paint beneath ink (`paintOrder`), on screen and in the saved SVG.
- A mouse reports constant pressure 0.5, which renders as a uniform line; no pointer-type field exists on `Stroke`.
- Smoothing values were tuned by eye and are deliberately not unit-tested.
- Existing strokes re-render with the current options on load, because points are stored raw.

## Why

Pens as presets, not separate tools, made a highlighter and a pencil cost no new rendering path. Deriving the kind avoided a format change. The tuning was done in the running app because pen feel cannot be judged from a unit test.

## Tests

[pens.test.ts](../../../src/ink/pens.test.ts), [strokeOptions.test.ts](../../../src/ink/strokeOptions.test.ts), [paintOrder.test.ts](../../../src/ink/paintOrder.test.ts), [PenGallery.test.tsx](../../../src/ink/PenGallery.test.tsx), [ink.test.ts](../../../src/store/ink.test.ts). Run: `npm test`.
