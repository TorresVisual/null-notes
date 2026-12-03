# One-click cards from tasks and callouts

## Summary

A worked problem or a numbered theorem can become a flashcard with one click. For a task, the problem text becomes the front and the handwritten solution, as an image, becomes the back. For a theorem, definition or similar callout, the name and number become the front and the body becomes the back. The card line is added right below the source, and nothing else in the note changes.

## Where

- [taskToFlashcard.ts](../../../src/lib/taskToFlashcard.ts): builds the Q&A line from the last Task and its Solution.
- [calloutToFlashcard.ts](../../../src/lib/calloutToFlashcard.ts): builds the line from the last numbered callout.
- [CardText.tsx](../../../src/components/CardText.tsx): draws an image inside a card's front or back.

## How it works

Both actions work on the last matching block in the note, the same place the "add task" action works. The task action reads the task's problem text as the front, and writes the Solution's ink drawing as a Markdown image on the back. The callout action matches the callout types THEOREM, LEMMA, COROLLARY, DEFINITION, EXAMPLE and ALGORITHM, and writes `Name Number :: body` as the card.

Each action inserts one line through the editor, with `refuseRewrite` guarding against a rewrite of the note. The card then behaves like any other Q&A card, from the review session onwards.

## Invariants and gotchas

- The action changes one line. A bigger rewrite of the note is refused.
- Only the last block is used. Earlier tasks or callouts need to be turned into cards by typing the line.
- The image on the back must be an ordinary image path, so it is portable like any other card.

## Why

The study workflow is to handwrite a solution and then turn it into a card, so the action follows that order and works on the most recent block. Reusing the Q&A line keeps every card in one format, so none of the scheduling code needs a special case. The rationale for cards from callouts and the task workflow is in [spaced-repetition-design](../../../docs/specs/spaced-repetition-design.md).

## Tests

- [taskToFlashcard.test.ts](../../../src/lib/taskToFlashcard.test.ts), [calloutToFlashcard.test.ts](../../../src/lib/calloutToFlashcard.test.ts). Run `npm test`.
