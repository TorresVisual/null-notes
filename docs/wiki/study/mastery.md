# Concept mastery

## Summary

Each approved concept in a course has a state: Unfamiliar, Learning, Developing, Strong or Mastered. The state comes from the student's [evidence](evidence.md) by written rules, and the Mastery view (course overview > Mastery) lists the evidence behind every state, with the points each attempt earned and the reason for the state. The same state drives what to study next, when a concept is due for review, and which practice item is offered.

## Where

- [study/mastery.rs](../../../src-tauri/src/study/mastery.rs): `assess`, the weights and thresholds (the rules are in its header table).
- [study/view.rs](../../../src-tauri/src/study/view.rs): `build`, state plus evidence rows per concept.
- [study/queue.rs](../../../src-tauri/src/study/queue.rs): `recommend`, the study queue.
- [study/schedule.rs](../../../src-tauri/src/study/schedule.rs): `review`, per-concept spaced review.
- [study/game.rs](../../../src-tauri/src/study/game.rs): `build`, the engagement layer (XP, level, streak, quests).
- [study/practice.rs](../../../src-tauri/src/study/practice.rs): `next`, the practice item picker.
- [commands/course.rs](../../../src-tauri/src/commands/course.rs): `course_mastery`, `course_queue`, `course_reviews`.
- [MasteryView.tsx](../../../src/components/MasteryView.tsx): the dialog.
- [ConceptMap.tsx](../../../src/components/ConceptMap.tsx), [conceptMap.ts](../../../src/lib/conceptMap.ts): the concept map at the top of the dialog; layout is the shared [graphLayout.ts](../../../src/lib/graphLayout.ts) of the Connections graph.
- [mastery.e2e.ts](../../../e2e/specs/mastery.e2e.ts): practice to mastery view.

## How it works

A success is an evidence attempt scoring at least 0.7. Only the first success on a question counts, plus its first success in an exam (a timed, closed sitting is new evidence); repeats earn no points and no success day, but a later miss still counts. A counted success earns its kind's weight: `exam`, `exercise`, `coding` 3; `predict` 2; `recall`, `flashcard`, `lesson` and the rest 1. A miss earns 0. A `lesson` has one item per concept, so [lessons](evidence.md#lessons-in-an-outside-chat) alone leave a concept at Learning.

| State | Needs |
|---|---|
| Unfamiliar | no evidence attempt |
| Learning | at least one evidence attempt |
| Developing | 2 points |
| Strong | 6 points, successes on 2 days, a success beyond flashcards, latest attempt a success |
| Mastered | 12 points, exercise/coding/exam successes on 2 days, latest a success |

`assess` is pure: attempts in, state, points, success days, evidence ids and reasons out. The other rules read that state:

- **Queue**: score = weakness (4 for Unfamiliar down to 0) x exam urgency + 3 if the latest attempt failed + 1 per idle week (max 3). The optional `examDate` in `.course.json` raises weak concepts as it nears; every entry lists its reasons.
- **Review**: a concept's evidence is replayed through the workspace scheduler (SM-2 or FSRS, see [schedulers](schedulers.md)); a score below 0.7 is Again, below 0.85 Hard, below 0.95 Good, else Easy.
- **Repeated mistakes**: per concept, an evidence item scored below 0.7 at least twice is listed with its kind and miss count, most missed first; the Mastery view shows them above the evidence.
- **Practice**: Unfamiliar and Learning get easy items, Developing medium, Strong and Mastered hard; an item seen in the concept's last 5 attempts is not offered again.

- **Engagement**: XP is the weight of an item's first success on evidence (repeats earn 0), each gain naming its attempt; the level is 1 + Mastered concepts, so XP never raises it, and each lecture (the concept area) has its own level from its Mastered concepts, shown beside its boss; the streak counts days with a success and a missed day pauses it; quests are the top 3 of the queue. A boss fight per lecture (group name = the concept's `lecture`) unlocks once every approved concept of it is at least Developing; `boss_sitting` refuses a locked one and otherwise sits a never-stored 15-minute exam of up to 4 recall questions and 1 exercise from that lecture ([mock exams](mock-exams.md)), so its grades are `exam` evidence. `"gamification": false` in the workspace's `.study.json` (Settings, Study) turns it off everywhere, and a course's own `gamification` value in `.course.json` overrides that; off means `course_game` returns nothing.

- **Concept map**: nodes are approved concepts, edges run from each `Needs first:` prerequisite (the body line the extractor writes) to the concept. A node is mastered at Mastered, locked while it is Unfamiliar and a prerequisite is below Developing, else in progress; names that match no approved concept draw no edge. It is the skill tree of the engagement layer.

## Invariants and gotchas

- Flashcards alone cap at Developing; one day of successes never reaches Strong; a failed latest attempt drops Strong to Developing.
- AI critiques never count, whatever their score ([evidence](evidence.md)).
- Nothing is stored: state, queue and reviews are recomputed from the log, so they cannot disagree with it.
- Concepts are matched by path (`Concepts/<name>.md`); only approved concepts are listed.
- A rule change moves every state at once. Change the table in `mastery.rs` and this page together.

## Why

Points with written weights make a state explainable ("why Developing?") and testable; demonstrating kinds outweigh recall because recognition on familiar ground is weak evidence. Requiring a second day keeps cramming from reading as understanding.

## Tests

`cargo test --lib study::` (rules, queue, schedule, picker); `MasteryView.test.tsx`, `conceptMap.test.ts` (map states and edges); `e2e/specs/mastery.e2e.ts` (a graded answer moves a concept from Learning to Developing).
