# Study evidence

## Summary

Every answer a student gives to a study item (a recall or exercise question, a coding challenge, a card grade) is logged as an attempt. Attempts are the only input to [mastery](mastery.md); nothing else moves a concept's state. Items themselves are described in [Study item formats](item-formats.md).

## Where

- [study_attempts.rs](../../../src-tauri/src/study_attempts.rs): `Attempt`, `AttemptResult`, `is_evidence`, `append`, `read_all`.
- [item-formats.md](item-formats.md): the item types attempts point at, and the runners that log them.
- ADR: [0001](../../adr/0001-study-state-storage.md) (why the log is append-only JSONL).

## How it works

One line per attempt in `<course>/.study/attempts/<device-id>.jsonl`:

| Field | Meaning |
|---|---|
| `id`, `t` | Unique id and ISO timestamp; the day is the first 10 characters of `t`. |
| `kind` | `recall`, `exercise`, `coding`, `predict`, `flashcard`, `exam`; sets the points a success earns. |
| `item`, `item_version` | `Study/File.md#qN` and the item's `version` when answered. |
| `concepts` | Paths of the concepts the item is evidence for (`Concepts/Halting.md`). |
| `answer` | What the student wrote. |
| `result` | `score` 0 to 1, `by` (who judged it), optional `note`. |
| `hints_used` | Hints opened first; omitted when 0. |

`result.by` decides whether the attempt is evidence:

- `self`: the student's own grade (Missed it 0, Partly 0.5, Got it 1).
- `check`: a deterministic check, such as the tests of a coding challenge (score 1 or 0).
- `ai`: a critique. It is advice and is logged, but never counts.

## Invariants and gotchas

- The log is append-only. Nothing edits or deletes a line; a correction is a new line (`supersedes` names the old one).
- One file per device, named by the app-data `device-id`, so two machines never write the same file and a sync merge cannot lose a line.
- No note save announces these files, so the watcher reports them (`study-changed`, [watcher.rs](../../../src-tauri/src/commands/watcher.rs) `is_study_path`) and they join the auto-commit's pending set, with `.course.json`, `.study.json` and `*.exam.json`.
- `append` ends a torn last line (no trailing newline) in the same write, so a crash never fuses two attempts.
- Anything unknown in `by` is not evidence. `is_evidence` is the one gate; mastery, the queue and scheduling all go through it.
- Attempts survive item edits: an item changed later is flagged outdated, but its attempts stay and cite the `item_version` they were made against.

## Why

An attempt log makes mastery rebuildable and explainable: the state is a function of lines a student can read, so no score is stored that could drift from its evidence. Excluding AI judgement keeps a model's opinion from lifting a grade the student never earned.

## Tests

`cargo test --lib study_attempts`; the grade round trip is in `e2e/specs/recall-runner.e2e.ts` and `e2e/specs/mastery.e2e.ts`.
