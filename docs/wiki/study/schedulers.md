# Schedulers: SM-2 and FSRS

## Summary

Cards are scheduled by SM-2 unless the workspace opts into FSRS. FSRS is a newer scheduler that predicts memory from past reviews, and it aims for a target recall rate (90% by default). The choice is per workspace and is changed in Settings. Switching does not move any card's due date. Each card picks up FSRS state the next time it is graded.

## Where

- [sm2.rs](../../../src-tauri/src/sm2.rs): SM-2, the default.
- [fsrs.rs](../../../src-tauri/src/fsrs.rs): FSRS-5 with its default weights, and `from_sm2` for carrying a card across.
- [scheduler.rs](../../../src-tauri/src/commands/scheduler.rs): reads and writes `.scheduler.json` in the workspace.
- [SettingsPanel.tsx](../../../src/components/SettingsPanel.tsx): the scheduler choice and the retention value.

## How it works

`.scheduler.json` holds either `sm2` or `fsrs` with a retention between 0.70 and 0.97. A missing or unreadable file means SM-2. Because the file sits in the workspace, it syncs with the notes, so every machine uses the same scheduler.

FSRS keeps two numbers, stability and difficulty, and writes them into the same schedule comment as SM-2's fields. It does not keep a review log. The last review date is derived from the due date minus the interval. When an SM-2 card is first graded under FSRS, its stability is set from its old interval, and its difficulty is mapped from its ease. Its due date is left as it was.

Concepts are scheduled too, from the attempt log alone ([schedule.rs](../../../src-tauri/src/study/schedule.rs), command `course_reviews`). History is replayed under SM-2; under FSRS only the latest attempt is graded by FSRS, from the SM-2 state carried through `from_sm2`. A score under 0.7 is Again, so a failure comes back sooner.

## Invariants and gotchas

- Switching the scheduler never changes a due date. Only the next grade does.
- The schedule comment carries both schedulers' fields. Removing either set of fields loses that scheduler's state.
- The scheduler file is workspace content, so it must stay plain JSON and merge cleanly.
- The FSRS weights are fixed defaults. There is no optimiser.

## Why

SM-2 is simple, predictable and already shipped, so it stays the default. FSRS is opt-in because its gains depend on a user's own history, and fixed weights are a starting point rather than a tuned model. Keeping the state in the comment and not in a review log means no extra file and no sync conflicts. The change that added it is `d5a601c` (closes #137), and the design it extends is spaced-repetition-design.

## Tests

- Rust: inline tests in [fsrs.rs](../../../src-tauri/src/fsrs.rs) and [scheduler.rs](../../../src-tauri/src/commands/scheduler.rs). Run `cargo test`.
- Frontend: [settingsSummary.test.ts](../../../src/lib/settingsSummary.test.ts). Run `npm test`.
