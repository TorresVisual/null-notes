# Card types and the slash picker

## Summary

There are three ways to write a card in a note: question and answer, cloze (a hidden span to fill in), and multiple choice. Multiple choice is graded for the user: pick the options you think are right, press Submit, and the app marks the answer. Typing `/flashcard` opens a picker that inserts the right syntax at the cursor, so nobody has to remember it.

## Where

- [notes.rs](../../../src-tauri/src/commands/notes.rs): `classify_card_line`, the multiple-choice block detection in `mc_option_line_positions`, `grade_mc_card`.
- [sm2.rs](../../../src-tauri/src/sm2.rs): `mc_auto_grade` and `Grade::from_rung`.
- [FlashcardTypeDialog.tsx](../../../src/components/FlashcardTypeDialog.tsx): the picker, with one stub per type.
- [SlashCommands.tsx](../../../src/editor/extensions/SlashCommands.tsx): the `/flashcard` entry.
- [ReviewSession.tsx](../../../src/components/ReviewSession.tsx): the multiple-choice branch (checkboxes, highlight, Next).

## How it works

- **Question and answer:** `Question :: Answer` on one line. The grade is self-assessed with the four buttons.
- **Cloze:** any line with `{{hidden text}}` spans. All spans on one line are revealed together as one card. The front shows `[...]` in their place.
- **Multiple choice:** a question line that ends in a bare `::`, followed by checkbox lines. `- [x]` marks a correct option, `- [ ]` a wrong one. Any number of options can be correct, so the user is picking a set, not one radio button.

The checkbox lines of a multiple-choice block are also task syntax. `mc_option_line_positions` is shared by the card and task extractors so that options never show up as to-dos in the Tasks view.

Grading a multiple-choice card is server-side. `grade_mc_card` re-reads the note, compares the picked set with the freshly read correct set, and turns the result into a grade with `mc_auto_grade`. A correct answer moves one step up the ladder (Again, Hard, Good, Easy) from the card's last grade, and a wrong answer one step down. A new card starts from Hard, so a first correct pick gives Good and a first miss gives Again. The result is then fed into the normal SM-2 or FSRS step. The correct indices are never stored in `index.db` and never sent to the frontend before grading.

Keyboard: digits 1 to 9 toggle options in the order shown, Space or Enter submits or advances.

## Invariants and gotchas

- Multiple-choice grading is exact set match. There is no partial credit.
- The correct answers never leave the backend before the user submits. Do not add them to `DueCard`.
- The picker stubs are plain text. The stub for multiple choice uses `- [ ]`/`- [x]` lines, so changing the option syntax changes the task extractor too.
- A `::` at the end of a line is a multiple-choice question, not a Q&A with an empty answer.

## Why

Multiple choice is auto-graded because asking a reviewer to self-assess a question whose answer is on screen trains the reviewer to press Good. Exact-set match is simpler to explain than partial credit and is the behaviour the spec chose. The one-rung ladder reuses the four SM-2 grades rather than adding a new scheduling path. The full reasoning is in [flashcard-question-types-design](../../../docs/specs/flashcard-question-types-design.md); the build plan is [flashcard-question-types](../../../docs/plans/flashcard-question-types.md).

## Tests

- Rust: `mc_auto_grade` tests in [sm2.rs](../../../src-tauri/src/sm2.rs); card and option extraction tests in [notes.rs](../../../src-tauri/src/commands/notes.rs). Run `cargo test`.
- Frontend: [FlashcardTypeDialog.test.tsx](../../../src/components/FlashcardTypeDialog.test.tsx), [ReviewSession.test.tsx](../../../src/components/ReviewSession.test.tsx). Run `npm test`.
- End to end: [flashcards.e2e.ts](../../../e2e/specs/flashcards.e2e.ts).
