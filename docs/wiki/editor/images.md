# Images and occlusion cards

## Summary

Images sit in the note with a lightbox and an optional figure number. Hover an image and choose "Occlusion cards" to draw rectangles over labels; each rectangle becomes its own flashcard that hides that region on the front and shows it on the back.

## Where

- [NoteImage.tsx](../../../src/editor/extensions/NoteImage.tsx), [ImageLightbox.tsx](../../../src/components/ImageLightbox.tsx), [useResolvedAssetSrc.ts](../../../src/hooks/useResolvedAssetSrc.ts).
- [OcclusionDialog.tsx](../../../src/components/OcclusionDialog.tsx), [OcclusionBox.tsx](../../../src/components/OcclusionBox.tsx), [occlusion.ts](../../../src/lib/occlusion.ts), [occlusionCards.ts](../../../src/editor/occlusionCards.ts).

## How it works

A card is one image line whose title is `occlude=x,y,w,h`, fractions of the image, followed by an `<!-- sr … -->` schedule comment. Regions of one diagram share the same `src`; that is the only association. The back is derived with `reveal=` at extraction time, never stored. Authoring inserts one paragraph per region after the source image or diagram. Review rendering lives in the study area ([study](../study/index.md)).

## Invariants and gotchas

- A card's identity is its line plus its `sr` comment, so the schedule follows the line through edits and reordering.
- A malformed rectangle (outside 0–1, zero size) is not a card; the line is just an image.
- Regions cannot be edited afterwards: delete the line and redraw.
- A sidecar path such as `Lecture 7.assets/p.png` contains spaces; encode at the Markdown boundary only.
- Mermaid blocks cannot be sources; export to an image first.

## Why

Storing several cards behind one line would have needed a second identity scheme and extra storage. One region per line reuses the existing scheduling, `grade_card_line` and suspend logic unchanged, and degrades to ordinary images in any other editor.

## Tests

[noteImage.test.ts](../../../src/editor/extensions/noteImage.test.ts), [occlusionAuthoring.test.tsx](../../../src/editor/extensions/occlusionAuthoring.test.tsx), [occlusionCards.test.ts](../../../src/editor/occlusionCards.test.ts), [imageLightbox.test.tsx](../../../src/editor/imageLightbox.test.tsx). Run: `npm test`.

Absorbed: `image-occlusion` spec.
