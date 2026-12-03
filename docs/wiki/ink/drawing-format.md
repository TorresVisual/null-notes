# Drawing data and the SVG sidecar

## Summary

A drawing is saved next to its note as an SVG file. You can open it in any viewer, it syncs with the workspace, and a drawing from an older version still opens.

## Where

- [types.ts](../../../src/ink/types.ts): `InkData`, `Stroke`, `Shape`, `TextItem`, `Pen`, `Tool`.
- [svgSerialiser.ts](../../../src/ink/svgSerialiser.ts): `inkDataToSvg` and `svgToInkData`.
- [bounds.ts](../../../src/ink/bounds.ts): ink bounds, `CROP_PADDING`, `MIN_EXTENT`.
- [ink.ts](../../../src/lib/ink.ts): `inkApi` read/write over IPC; [ink.rs](../../../src-tauri/src/commands/ink.rs): the commands.

## How it works

`InkData` holds strokes (raw points with pressure), shapes (line, circle, rect, arrow), text items and the declared extent (`originX`, `originY`, `width`, `height`). The serialiser writes one SVG: strokes as filled `<path>`s from perfect-freehand, shapes by `data-kind`, text as `<text>`, and the extent in `viewBox` plus `data-*` attributes. Reading is the inverse; the points are kept in the file so a stroke can be re-rendered or split later.

`inkApi.write` also registers the sidecar as a pending git path, because a sidecar write never goes through a note save. The sidecar is `Note.ink/<id>.svg`, inside the workspace ([storage boundary](../storage/index.md)).

## Invariants and gotchas

- Stored coordinates of existing ink never move; only the declared extent changes.
- The reader defaults a missing origin to 0 and widens the extent to cover the content, so old, hand-edited and merged files load.
- Arrow shapes are `<path data-kind="arrow">`; the parser tells them from stroke paths by that attribute.
- The SVG is untrusted (a synced file): previews go through `sanitizeNoteHtml` ([inline preview](inline-preview.md)).
- Paint order is highlighters first, in the canvas and the SVG alike ([pens](pens.md)).
- The ruler, lasso selection and camera are never serialised.
- On save the extent is the ink bounds plus 40 units, at least 200 (`MIN_EXTENT`), so a lone dot is not a speck.

## Why

SVG keeps the drawing viewable outside the app and merge-friendly beside the note. The format grew without a migration: the origin attributes (from the infinite-page work) default to 0, and the camera work kept the file untouched on purpose. Pen kind is not stored; it is derived from `opacity` and `thinning`, so the format never needed a field for it.

## Tests

[svgSerialiser.test.ts](../../../src/ink/svgSerialiser.test.ts), [bounds.test.ts](../../../src/ink/bounds.test.ts), [inkCanvasSaved.test.tsx](../../../src/ink/inkCanvasSaved.test.tsx). Run: `npm test`.
