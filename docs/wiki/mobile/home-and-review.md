# Home and review on phones

Covers the review-first Home tab, the Deck and review screens on a phone, and how review is reached from the More sheet.

## Summary

The Home tab leads with one large card: the single best next action. If flashcards are due it says how many and offers to start a review. If nothing is due it offers to pick up the last note you edited, and says "All caught up" when the workspace has cards but none are due. A workspace with no flashcards never shows review UI on Home. Below the card are Continue, Recent and Open tasks. Review is not a bottom tab; it is opened from the More sheet, so "All caught up" never leads to a dead end.

## Where

- [`MobileHome.tsx`](../../../src/components/MobileHome.tsx): the phone wrapper for Home.
- [`HomeView.tsx`](../../../src/components/HomeView.tsx): Continue, Recent, Open tasks and the best-next-action card.
- [`MoreSheet.tsx`](../../../src/components/MoreSheet.tsx): the Review entry and the Deck & cram entry.
- [`DeckView.tsx`](../../../src/components/DeckView.tsx): the deck list.
- [`ReviewSession.tsx`](../../../src/components/ReviewSession.tsx): the grading flow.
- [`ReviewMenuSheet.tsx`](../../../src/components/ReviewMenuSheet.tsx): the review options sheet.
- [`DeckMobileBody.tsx`](../../../src/components/DeckMobileBody.tsx), [`DeckCardSheet.tsx`](../../../src/components/DeckCardSheet.tsx): the phone layout of deck and card detail.

## How it works

Home reads the same data as desktop Home: due cards, the last-edited note and open tasks. The phone shell only chooses which of these to show first. Review opens full-screen from the More sheet with the existing `DeckView` and `ReviewSession` flow.

Grading is unchanged: the session still uses the spaced-repetition grades from the core. The phone pass only changed how review is reached. The jot-and-review spec leaves the review screen for a later mobile pass, with touch-sized grading and tap-to-reveal expected there.

When the top card shows the last-edited note, the Continue list leaves that note out, so the same note does not appear twice.

## Invariants and gotchas

- Review UI on Home is gated on the workspace having flashcards. An empty workspace shows no review card.
- Do not add review back as a bottom tab without revisiting the tab budget: the tab bar has four slots.
- Scheduling and grading live in the Rust core ([`fsrs.rs`](../../../src-tauri/src/fsrs.rs), [`sm2.rs`](../../../src-tauri/src/sm2.rs)). Mobile does not reimplement them.
- Touch-sized grading is the later review pass. Do not claim it is done without checking the review screen on a device.

## Why

The app is used on a phone mostly to review, so review is the first thing Home offers. Review was moved out of the bottom bar and into the More sheet so the tab bar stays four items, and so the "All caught up" state is not a dead end.

Sources: [mobile-jot-and-review-design.md](../../specs/mobile-jot-and-review-design.md) (the Home decision and "My calls"), [spaced-repetition-design.md](../../specs/spaced-repetition-design.md).

## Tests

- `npx vitest run src/components/ReviewSession.test.tsx` covers the review flow.
- Home and More behaviour is checked on a device or emulator. Screenshots are compared against a reference element, not only checked for a className.
