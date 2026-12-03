# Draw ribbon

## Summary

A single top bar in the full-screen editor: pen gallery, eraser, lasso, text, ruler, shapes, undo, redo, zoom and Done. Clicking a tool again opens its options.

## Where

- [DrawRibbon.tsx](../../../src/ink/DrawRibbon.tsx), [PenGallery.tsx](../../../src/ink/PenGallery.tsx), [PenSample.tsx](../../../src/ink/PenSample.tsx).
- [PenFlyout.tsx](../../../src/ink/PenFlyout.tsx), [ToolFlyout.tsx](../../../src/ink/ToolFlyout.tsx): the option panels.
- [ribbonShortcuts.ts](../../../src/ink/ribbonShortcuts.ts): tool letters.
- [ink.ts](../../../src/store/ink.ts): the shared store.

## How it works

The ribbon reads and writes `useInkStore`. The pen gallery shows each preset as a sample stroke in its own colour, width and opacity. The first click on a tool activates it; a second click while active opens its flyout (thickness and colours for pens, point/stroke and size for the eraser, size for text). The shapes button remembers the last shape and reads as active for any shape tool. Delete shows only with a selection.

Shortcuts: P pen, E eraser, L lasso, T text, Ctrl+Z and Ctrl+Y; Escape closes a flyout, then the overlay.

## Invariants and gotchas

- Letter shortcuts ignore events from inputs, textareas and contenteditable, prevented events, and any with Ctrl, Meta or Alt, or typing a label would switch tools.
- Clicking the pen while another tool is active only switches back to it.
- Narrow screens scroll the ribbon horizontally with undo, redo and Done pinned right; there is no separate mobile layout.
- New ribbon classNames need matching rules in `src/index.css`; check by screenshot.

## Why

A dense row of small icons did not scale to pens with colours and widths. A OneNote-style gallery with flyouts did. No add, delete or reorder pen UI was built; only existing presets are edited. Fit-width was left out because "width" was undefined until the camera landed.

## Tests

[DrawRibbon.test.tsx](../../../src/ink/DrawRibbon.test.tsx), [PenGallery.test.tsx](../../../src/ink/PenGallery.test.tsx), [ribbonShortcuts.test.ts](../../../src/ink/ribbonShortcuts.test.ts). Run: `npm test`.
