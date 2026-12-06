# Mock exams

## Summary

Course overview > Mock exam builds an exam from approved recall and exercise items, runs it against a countdown with the solutions hidden, and on submit (button or time up) shows each solution so the student grades their own answer. Each grade is logged as an `exam` attempt, which is evidence at the top weight (see [mastery](mastery.md)). "Check with AI" is available per answer as advice; like practice, it moves no mastery.

## Where

- [ai/exam.rs](../../../src-tauri/src/ai/exam.rs): the spec and builder ([item-formats](item-formats.md#exam-builder)), `sitting`, `spec_names`, `grade_answer`.
- [commands/course.rs](../../../src-tauri/src/commands/course.rs): `save_exam_spec`, `list_exam_specs`, `exam_sitting`, `grade_exam_answer`.
- [ExamRunner.tsx](../../../src/components/ExamRunner.tsx): the builder form, the timed sitting and the review.
- [exam.e2e.ts](../../../e2e/specs/exam.e2e.ts): build, sit, submit, grade, open the report, read the attempt line.

Boss fights (Mastery > Boss fights, see [mastery](mastery.md)) reuse the runner through its `boss` prop: `boss_sitting` builds the spec in memory, so no `.exam.json` is written.

## Invariants and gotchas

- Nothing is logged while sitting. An answer reaches the log only with the student's grade; closing during the review loses ungraded answers.
- The runner is closable only before the start and after the submit, so a sitting cannot be abandoned by a stray click.
- Flashcard and coding items are not drawn into the runner: it asks written questions only.
- In the review each question shows its result (the own grade and points, or "Not graded yet"), the model solution as the explanation, and an optional AI critique labelled "AI advice, not graded". No exam question type is deterministically gradable (flashcard and coding items are not drawn), so the own grade is the only result.
- After grading, Report lists the concepts of questions not fully marked, each with its rank and reasons in the recommendation queue (`course_queue`), and the items from this exam missed more than once (`course_mastery`'s `repeated`).
- The countdown is the wall clock from the start, so a background tab does not stretch the time.

## Why

Self-grading is the only evidence the mastery rules accept besides deterministic checks; an AI grade stays advice, so an exam cannot be passed by the model alone.
