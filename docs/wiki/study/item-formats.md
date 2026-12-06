# Study item formats

## Summary

A study item is a note in a course's `Study/` folder whose frontmatter `type` is `flashcard`, `recall`, `exercise` or `coding`. A mock exam is a session built from these, not a fifth type (#283). `parse_item` reads a note and `render_item` writes it back; the round trip is exact.

## Where

- [study_item.rs](../../../src-tauri/src/study_item.rs): `Item`, `parse_item`, `render_item`.
- ADRs: [0001](../../adr/0001-study-state-storage.md) (attempts cite `item#qN`), [0002](../../adr/0002-course-layout.md) (`Study/`).

## How it works

Frontmatter:

| Key | Meaning |
|---|---|
| `type` | `flashcard`, `recall`, `exercise`, `coding`. Required; anything else is refused. |
| `concepts` | Wiki-links to concept notes the item is evidence for. |
| `source` | Where it came from: `user` (default), `ai`, or a link such as `[[Lecture 03#s12]]`. |
| `version` | Integer, default 1. Generation sets it to the item's place in its history (`<Item>.versions/vNNNN.md`, via `draft::submit_item`), so regenerating gives version 2 and keeps version 1's text (`draft::version_text`). An attempt's `item_version` cites it. Bump it by hand when an edit changes what a correct answer is. |
| `source_hash` | `study_item::source_hash` of the source note's body when the item was made. Reindex compares it with the note now (`db/study.rs`) and sets `study_items.outdated`; nothing is rewritten, attempts included. No hash, no flag. |

Body:

- **flashcard**: the existing card syntax (`Q :: A`, cloze, multiple choice), kept verbatim. Cards, scheduling and review are unchanged.
- **recall, exercise, coding**: one `## qN` section per question; `qN` is the anchor in an attempt's `item` field. A section is the prompt, then the answer as a `> [!answer]` callout.
- **coding** adds fenced blocks tagged `<language> starter` and `<language> tests` between the prompt and the answer.

````markdown
## q1

Write `f(x)` returning x.

```python starter
def f(x):
    pass
```

```python tests
assert f(1) == 1
```

> [!answer]
> def f(x):
>     return x
````

## Invariants and gotchas

- Headings inside code fences are never questions; ordinary fences stay in the prompt.
- Only `## q<digits>` opens a question. Text before the first one is dropped.
- Review: a generated item carries `status: draft` and is invisible to practice until approved. `ai/items.rs` lists drafts, approves, rejects (deletes) and edits them (an edit stays a draft and must still parse); the UI is `ItemReview` ("Study items" in the course overview). `items::practicable` is the only list practice may read: it returns items with no `status` (the user's own) or `approved`, never a draft or any other status. Only notes directly in `Study/` can be reviewed.
- Generation: `ai/recall.rs` (`generate_recall`) turns an approved lecture note into conceptual, compare and explain-from-memory `recall` drafts, one note per question (`Study/<Lecture> recall N.md`). The prompt lists the lecture's approved concepts only; a question that cites no slide the note has, or names none of those concepts, is dropped. `source` is `[[Lecture#sN]]` and `source_hash` is set, so edits to the lecture mark the item outdated. Re-running never overwrites an approved or edited item. Button: the Generate item in a lecture's menu in the course overview.
- Exercises: `ai/exercise.rs` (`generate_exercises`) drafts `exercise` items (`Study/<Lecture> exercise N.md`, easy to hard) from an approved lecture note, traced like recall. A question carries `> [!hint]` callouts (gentlest first) before its `> [!answer]` (the solution); the frontmatter has `difficulty` (`easy`/`medium`/`hard`) and `verified`. A second model run solves each exercise and checks the solution: a wrong one is dropped, one it cannot check (or whose check call fails) gets `verified: false`, which review shows as "unverified". An exercise with no hint is dropped. Button: the Generate item in a lecture's menu in the course overview.
- Flashcards: `ai/flashcard.rs` (`generate_flashcards`) drafts `flashcard` items (`Study/<Lecture> card N.md`, one card each, numbered after those already there) in the existing syntax: `Q :: A` or cloze, never multiple choice. Traced like recall, and each answer is checked against the note like an exercise solution (wrong: dropped; unchecked: `verified: false`, shown as "unverified"). A card whose words overlap a card already in the lecture note or `Study/` by 70% or more, or an earlier one of the run, is skipped, and a question opening with the same two words as two kept cards is too. Button: the Generate item in a lecture's menu in the course overview.
- Coding challenges: `ai/coding.rs` (`generate_coding`) drafts `coding` items (`Study/<Lecture> coding N.md`) of five kinds (comprehension, implementation, debugging, output prediction, complexity), traced like recall. The course's `codeLanguage` decides the type: a real language gets real code, `pseudocode` gets pseudocode tasks and no tests. An implementation task in a real language is dropped without a starter or tests, or when the tests use randomness, time, input or the network. Its reference solution (the answer) must pass the tests before the draft is written: `run_tests` runs solution + tests as one Python script in a temp dir, no shell, no stdin, 10 s limit, and a failure, overrun or non-Python language drops the item (`verified: true` marks the ones that passed). That is the one run of model-written code and happens at generation only; practice runs the tests of approved items, and review shows them as the draft's fenced `tests` block. No UI button yet.
- Not yet wired to the index.

## Why

Items are Markdown so they trace, edit and sync like notes ([ADR 0001](../../adr/0001-study-state-storage.md)). Flashcards reuse the card syntax so existing cards need no migration.

## Tests

`cargo test --lib study_item` (round trip per type, fences, defaults, refusal); `cargo test --lib ai::items` (drafts hidden from practice, edits, rejection limits); `cargo test --lib ai::recall` (fake provider: sources cited, untraceable dropped, drafts only); `cargo test --lib ai::exercise` (hints, difficulty order, second-run check); `cargo test --lib ai::flashcard` (card syntax, duplicates, stem cap, answer check); `cargo test --lib ai::coding` (solution must pass tests, deterministic tests, language, runner); `ItemReview.test.tsx`.

## Answer critique

`ai/critique.rs` critiques a free-text answer with its own prompt and `critique()` interface (not `Provider::evaluate`). The result is advice: feedback ending in a Sources line of the item's concepts' `[[Lecture 03#s12]]` links (`with_sources` does the same for solution reveals), plus an advisory score. A `Critique` cannot become an attempt, and `study_attempts::is_evidence` accepts only `by: "self"` or `"check"`, so mastery must skip `by: "ai"` lines. Tests: `cargo test --lib ai::critique`, `cargo test --lib study_attempts`.

## Coding challenge runner

`ai/practice.rs` `run_challenge` (command `run_challenge`) runs the student's code against an approved `coding` item's `tests` through `ai/coding.rs` `run_tests`: Python only, no shell, no stdin, 10 s limit, temp dir. A draft is never found (`find` skips unapproved items), so unapproved model-written tests cannot run; an item without tests or in a language that cannot run is refused and logs nothing. Pass or fail is the exit status of the tests, logged as a `by: "check"` attempt (score 1 or 0), which is evidence. Only an explicit call runs it. No UI yet. Tests: `cargo test --lib ai::practice`.

## Pseudocode challenge

A pseudocode course cannot run code, so an `implementation` item's ` ```pseudocode tests ` block lists the constructs a correct answer must use, one per line (`generate_coding` asks for them and skips the run-the-solution step; `verified` stays unset). `ai/practice.rs` `check_pseudocode` (command `check_pseudocode`) returns the ones the student's text lacks (`coding::missing_constructs`: case-insensitive, whole-word text match). Nothing runs and nothing is logged, because a present construct does not make an answer right. The rest is the recall path: `critique_answer` (advice, `by: "ai"`) and `grade_answer` (the student's own grade, the only evidence). No UI yet. Tests: `cargo test --lib ai::coding ai::practice`.

## Recall and exercise runner

`CourseOverview` > Practise opens `RecallRunner.tsx`, which asks the course's approved `recall` and `exercise` questions (`ai/practice.rs`, commands `practice_questions`, `critique_answer`, `grade_answer`). The student answers, then checks with AI (the critique, logged `by: "ai"`; when the answer is incomplete the model's `follow_up` question is shown and the answer can be revised and checked again) or reveals the solution, whose Sources line links the concepts' slides. An exercise's hints open one at a time ("Show hint (n of m)"); the grade's attempt records `hints_used` (omitted from the line when 0, so the schema stays v1). Grading (Missed it / Partly / Got it) logs a `by: "self"` attempt, the only evidence. Every critique and grade appends one line to `.study/attempts/<device-id>.jsonl`; the device id is `device-id` in the app data dir, so it never syncs. Tests: `cargo test --lib ai::practice`, `RecallRunner.test.tsx`, `e2e/specs/recall-runner.e2e.ts` (reveal and grade only; the critique needs a real model).

## Exam builder

`ai/exam.rs` builds a mock exam from a saved spec: lectures, minutes, difficulty and sections (item type, count, points per item). The spec is workspace data, pretty-printed JSON at `Study/Exams/<name>.exam.json` with one section per line so it merges (commands `save_exam_spec`, `build_exam`). An exam draws only from `items::practicable_paths`, so a draft never appears; an item belongs to the lecture its `source` links, and a section the pool cannot fill is an error, not a short exam. The UI is [mock exams](mock-exams.md). Tests: `cargo test --lib ai::exam`.

## Anki export

`CourseOverview` > Export to Anki (command `export_anki`, `study/anki.rs`) writes the course's own and approved `flashcard` items, never drafts, as a tab-separated text file with `#` headers (Anki 2.1.54+ reads it, File > Import). The deck is the course name, concepts become tags. `Q :: A` and multiple choice are `Basic` notes, cloze is a `Cloze` note with every span `c1` (one card, as here). Note text is HTML-escaped; `$` maths becomes MathJax delimiters. Cards with an image (occlusion included) are left out and counted, because the file carries no media. Scheduling is not exported, and inline cards in ordinary notes are not included. The notetype names are Anki's English ones; a collection in another language maps them in the import dialog. Tests: `cargo test --lib anki`, `CourseOverview.test.tsx`.

## Past-exam import

`ai/past_exam.rs` (command `import_past_exam`, course overview > Import past exam) turns an old exam, as a PDF and/or PNG screenshots (at most 20 pages), into `exercise` drafts `Study/<Exam> exam N.md`, sourced `[[<Exam>]]` (named after the first file) so a spec's `lectures` can name the exam like a lecture (`list_past_exams` feeds the mock-exam picker). A PDF's text layer is the converter's output; the model structures it into questions (using the exam's printed solution, else writing one), and a second run compares every question with the rendered page images and repairs what the converter dropped or garbled. A question that run cannot vouch for, or whose solution a third run does not confirm, gets `verified: false` (shown "unverified" in review). Everything is a draft until approved in "Review items". A scanned or screenshot exam relies on the model reading the images, as `image_to_mermaid` does. Tests: `cargo test --lib ai::past_exam`, `CourseOverview.test.tsx`.
