# Cram mode

## Summary

Cram drills a chosen group of cards right now, shuffled, whatever their due dates. The deck view shows the groups as chips: New, then Category 1, 2 and so on by how many clean answers in a row each card has, plus a Struggling group for cards that keep failing. Pressing Cram on a chip starts a session over that group only. Grading in a cram session works exactly like a normal review, and a card that is graded out of the group leaves it.

## Where

- [sm2.rs](../../../src-tauri/src/sm2.rs): `next_streak`, the clean-answer counter.
- [cardGroups.ts](../../../src/lib/cardGroups.ts): groups cards by streak, with the struggling split.
- [DeckView.tsx](../../../src/components/DeckView.tsx): the category chips and the Cram button.
- [ReviewSession.tsx](../../../src/components/ReviewSession.tsx): the `cram` branch of `ReviewMode`.
- [notes.rs](../../../src-tauri/src/commands/notes.rs): `list_cram_cards` and `list_cards_by_category` in [db/notes.rs](../../../src-tauri/src/db/notes.rs).

## How it works

The streak counts clean answers only. Good or Easy adds one, Again resets to zero, and Hard leaves it unchanged, so a Hard answer neither promotes nor punishes. The streak lives in the card's schedule comment, next to its ease and interval, and in a `streak` column of `review_cards`.

Cram does not change any due date. The session fetches the group from `list_cram_cards` and shuffles it on the client. Each grade goes through the same `grade_card` or `grade_mc_card` command as a normal review, so the schedule still moves. After every grade the chips are refreshed, so a card that leaves its group is no longer counted in it.

Struggling is a separate group. A card at streak 0 that has lapsed (an Again on a card already reviewed) is in it, not in New. This stops a repeatedly failed card from being hidden among the new ones.

## Invariants and gotchas

- Cram never moves a due date by itself. It only reschedules through the normal grades.
- Grading always goes through the normal commands. Do not add a cram-only grade path.
- The streak is additive with no cap. There is no "mastered" state, and the 21-day display threshold in the deck view is only a label.
- Cram lists exclude suspended cards, as the due queue does.

## Why

The due queue only shows a card when its interval has passed, so a card answered correctly once cannot be drilled again the same day. A separate counter was chosen over reusing `reps`, because `reps` also counts Hard answers, which are not clean. Cram reuses the existing grading path, so it adds no new scheduling logic. The full reasoning is in [cram-mode-design](../../../docs/specs/cram-mode-design.md); the build plan is [cram-mode](../../../docs/plans/cram-mode.md).

## Tests

- Rust: `next_streak` tests in [sm2.rs](../../../src-tauri/src/sm2.rs); category queries in [notes.rs](../../../src-tauri/src/commands/notes.rs). Run `cargo test`.
- Frontend: [cardGroups.test.ts](../../../src/lib/cardGroups.test.ts), [ReviewSession.test.tsx](../../../src/components/ReviewSession.test.tsx), [DeckView.test.tsx](../../../src/components/DeckView.test.tsx). Run `npm test`.
- End to end: [cram-mode.e2e.ts](../../../e2e/specs/cram-mode.e2e.ts).
