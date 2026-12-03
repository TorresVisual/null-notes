# Deck view

## Summary

The deck view is the whole card collection, not only the due queue. It lists every card with its status (New, Due, Suspended, or the day it is next due), groups them by note or by streak, filters to all, due or suspended cards, and shows a 14-day forecast of upcoming reviews. From here a user can start a cram session on a group, start a review of a tag, or open a card's line in its note.

## Where

- [DeckView.tsx](../../../src/components/DeckView.tsx): the desktop view, with the forecast and the group chips.
- [DeckMobileBody.tsx](../../../src/components/DeckMobileBody.tsx) and [DeckCardSheet.tsx](../../../src/components/DeckCardSheet.tsx): the phone layout, as Study and Cards tabs.
- [DueForecast.tsx](../../../src/components/DueForecast.tsx): the 14-day bar chart.
- [cardGroups.ts](../../../src/lib/cardGroups.ts): grouping by note or streak.
- [cardStatus.ts](../../../src/lib/cardStatus.ts): the status label and tone for each card.
- [cardJump.ts](../../../src/lib/cardJump.ts): opens a card's line in its note, highlighted.
- [notes.rs](../../../src-tauri/src/commands/notes.rs): `list_all_cards`, `list_tag_cards`, `set_card_suspended`.

## How it works

`list_all_cards` returns every card in the workspace with its schedule, tags and suspension state, and the view filters and groups them on the client. Status is computed from the due date against today. A card is New when it has never been graded and has no lapses. Otherwise it shows Due, or the number of days until it is next due. Suspended cards keep their schedule and are kept out of every queue until they are unsuspended.

Opening a card (or the Edit control) jumps to its line in the note and highlights it. The highlight is a decoration only, so the note itself is not changed.

Tag review starts a review session over the cards that carry the chosen tags. The deck view passes the tags to the review overlay.

## Invariants and gotchas

- The view is browse and review only. Card text is edited in the note, not in the deck view.
- Filtering is on the client, like the other list views. The backend does no tag or note filtering for this list.
- The 21-day "mastered" bucket is a display threshold on the interval. It is not a scheduling state.
- Phone and desktop share the same data. A change to one card's status rule must be checked in both bodies.

## Why

A due-only queue cannot show what is coming or let the user find a card to fix. Keeping the list simple, with the grouping done on the client, matches the task and tag views and keeps the backend to one query. Editing stays in the note so that the file remains the single source. The mobile layout splits the same data into tabs because a phone cannot show the forecast and the list at once. The design is in [flashcard-question-types-design](../../../docs/specs/flashcard-question-types-design.md) (deck view section) and [mobile-jot-and-review-design](../../../docs/specs/mobile-jot-and-review-design.md); the build plans are [flashcard-question-types](../../../docs/plans/flashcard-question-types.md) and [mobile-jot-and-review](../../../docs/plans/mobile-jot-and-review.md).

## Tests

- [DeckView.test.tsx](../../../src/components/DeckView.test.tsx), [cardGroups.test.ts](../../../src/lib/cardGroups.test.ts), [cardStatus.test.ts](../../../src/lib/cardStatus.test.ts), [cardJump.test.ts](../../../src/lib/cardJump.test.ts). Run `npm test`.
- End to end: [flashcards.e2e.ts](../../../e2e/specs/flashcards.e2e.ts).
