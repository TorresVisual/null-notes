# Image occlusion cards

## Summary

Pick a diagram or image, drag boxes over the parts to test, and confirm. Each box becomes its own card: on the front the box is hidden, and on the back it is outlined. Each box is scheduled separately, so a six-label diagram gives six cards that come up on their own schedules.

## Where

- [OcclusionDialog.tsx](../../../src/components/OcclusionDialog.tsx): the drawing dialog, opened from a note image or a diagram block.
- [useRegionDrawing.ts](../../../src/hooks/useRegionDrawing.ts): drag to draw, click to remove.
- [OcclusionBox.tsx](../../../src/components/OcclusionBox.tsx): draws the box over the image in the review session and the deck view.
- [occlusionAuthoring.test.tsx](../../../src/editor/extensions/occlusionAuthoring.test.tsx): the insert path.
- [notes.rs](../../../src-tauri/src/commands/notes.rs): `parse_occlusion_line`, the occlusion branch of `classify_card_line`.

## How it works

Each region is one line in the note: an image whose title holds the rectangle as fractions of the image size, followed by its own schedule comment.

```
![Pipeline](Lecture%207.assets/p.png "occlude=0.1,0.2,0.3,0.1")
<!-- sr due=2026-08-21 ease=2.50 interval=6 reps=2 -->
![Pipeline](Lecture%207.assets/p.png "occlude=0.5,0.5,0.25,0.25")
```

The regions share one source image, and that is the only link between them. No extra storage is needed. The back of a card is the same image with `reveal=` in place of `occlude=`, which is derived from the line each time and never stored. The review session drops the front once the card is revealed, so the image does not appear twice.

Confirming the dialog inserts one paragraph per region after the source block. In the note each card shows as a thumbnail with its box, so it can be deleted like any image. Diagrams are addressed by their exported `.svg` file, because a Mermaid block has no image file of its own.

## Invariants and gotchas

- A region is one line, and identity is that line. Editing a box's coordinates means deleting the line and drawing it again. The card's schedule goes with the line.
- A rectangle outside 0 to 1, zero-sized, or not four numbers is not a card. A broken title is just an image.
- Occlusion cards are not a source for further cards.
- Mermaid blocks cannot be a source. Export or screenshot them to an image first.
- The line index is the card's position, so a note edited on disk between building the queue and grading is caught by the same staleness check as every other card.

## Why

Attaching the box to its own line means the schedule follows the line through edits and reordering, with no second identity scheme and no per-sub-card storage. The alternatives were a sub-card index inside one line, or a box id kept in a sidecar. Both need extra state that must survive merges. Rectangles as fractions keep a box correct at any display size. The full reasoning is in [image-occlusion-design](../../../docs/specs/image-occlusion-design.md).

## Tests

- [OcclusionDialog.test.tsx](../../../src/components/OcclusionDialog.test.tsx), [occlusionAuthoring.test.tsx](../../../src/editor/extensions/occlusionAuthoring.test.tsx), [CardText.test.tsx](../../../src/components/CardText.test.tsx). Run `npm test`.
- Rust: occlusion line tests in [notes.rs](../../../src-tauri/src/commands/notes.rs). Run `cargo test`.
