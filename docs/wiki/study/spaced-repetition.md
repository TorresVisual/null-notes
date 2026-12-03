# Spaced repetition

## Summary

Any line in a note can become a review card: a `Question :: Answer` line or a line with a `{{hidden}}` span. Cards that are due appear in a review session, where the user reveals the answer and grades it Again, Hard, Good or Easy. The next due date depends on the grade. A Undo button and the keyboard (Space or Enter to reveal, 1 to 9 to pick options, Ctrl+Z to undo) keep the session fast.

## Where

- [srCards.ts](../../../src/lib/srCards.ts): recognises a card's own text so the editor can highlight it.
- [SrState.tsx](../../../src/editor/extensions/SrState.tsx): keeps the schedule comment alive through the editor's Markdown round trip.
- [SrCardHighlight.ts](../../../src/editor/extensions/SrCardHighlight.ts): the highlight decoration in the editor.
- [notes.rs](../../../src-tauri/src/commands/notes.rs): `extract_cards`, `classify_card_line`, `grade_card`, `list_due_cards`, `set_card_suspended`.
- [sm2.rs](../../../src-tauri/src/sm2.rs): the SM-2 arithmetic, pure and I/O free.
- [ReviewSession.tsx](../../../src/components/ReviewSession.tsx): the review overlay, keyboard handling and undo.
- [db/notes.rs](../../../src-tauri/src/db/notes.rs): the derived `review_cards` table.

## How it works

A card's schedule lives on the line directly below it, as a comment:

```
What is Big-O of binary search? :: O(log n)
<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good streak=2 lapses=0 suspended=false -->
```

A card without that comment is new: due today, with default ease 2.5. The comment is written on the card's first grade, never before. Extraction is line based, so a card's identity is its line index. `grade_card` re-reads the note from disk and refuses to grade if the line no longer holds a card.

`reindex_note` rebuilds the `review_cards` table from the note text, the same way it rebuilds tags and tasks. Deleting `index.db` therefore loses no schedule, because the schedule is in the note. Grading writes the note through the normal atomic save path. The due queue is `due <= today`, ordered by due date. An Again on a card that was already reviewed increments `lapses` (`next_lapses` in [sm2.rs](../../../src-tauri/src/sm2.rs)); a card at streak 0 with lapses is shown as struggling in the deck view.

The scheduler is SM-2 by default. An opt-in FSRS scheduler can be switched on per workspace, see [schedulers](schedulers.md).

## Invariants and gotchas

- The schedule comment is the only copy of review history. Never treat `review_cards` as authoritative.
- The editor's Markdown parser silently drops raw HTML comments. `SrState` rewrites them into a hidden node before the parse, and without it opening and saving a note would reset every card in it.
- A grade on a line that no longer holds a card is an error, not a silent write to another line.
- New cards are due immediately, but the first grade always gives the reps-1 interval, whichever button was pressed.
- Card syntax must stay plain Markdown that reads correctly in any other editor. No new block syntax.
- Image occlusion and multiple choice cards use the same comment and the same grading path. See [card types](card-types.md) and [image occlusion](image-occlusion.md).

## Why

Schedule state lives in the note, not in a sidecar JSON or only in the index. Notes move and rename without key tracking, and the schedule merges as plain text under Git sync. A sidecar would produce conflicts that cannot be resolved. The line-based identity follows the existing task and toggle design. The rejected alternatives were a stored card id (it needs key tracking) and Anki-style sub-cards per cloze span (one card per line matches how every other extractor works). The full reasoning is in [spaced-repetition-design](../../../docs/specs/spaced-repetition-design.md); the build plan is [spaced-repetition](../../../docs/plans/spaced-repetition.md).

## Tests

- Rust: inline tests in [sm2.rs](../../../src-tauri/src/sm2.rs) and [notes.rs](../../../src-tauri/src/commands/notes.rs). Run `cargo test`.
- Frontend: [srCards.test.ts](../../../src/lib/srCards.test.ts), [srState.test.ts](../../../src/editor/extensions/srState.test.ts), [srCardHighlight.test.ts](../../../src/editor/extensions/srCardHighlight.test.ts), [ReviewSession.test.tsx](../../../src/components/ReviewSession.test.tsx). Run `npm test`.
- End to end: [p9-3-spaced-repetition.e2e.ts](../../../e2e/specs/p9-3-spaced-repetition.e2e.ts), [flashcards.e2e.ts](../../../e2e/specs/flashcards.e2e.ts).
