# 0002. Course layout and marker file

Status: accepted (2026-12-04). Closes #292. Architecture: #283. Builds on [0001](0001-study-state-storage.md).

## Context

The brief suggests a tree with a folder per lecture. The app's storage rules put a note's sidecars beside it, named after it (`Lecture 03.assets/`, `.ink/`, `.diagrams/`, `.pdf/`), and rename, trash and restore move the four suffixes together. A note inside its own folder would need new move code. The real courses already follow the sidecar rule: each course is a folder of flat lecture notes with sidecar siblings, with `Assignments/` or `Exercises/` subfolders, and a course is often opened as a workspace of its own.

## Decision

- A **course** is a folder containing `.course.json`. Courses may sit anywhere in a workspace, or be the workspace root. No required parent folder.
- **Lectures are ordinary notes** directly in the course folder, with ordinary sidecars. There is no `Lectures/` folder, and no folder per lecture.
- A note **is a lecture** if its frontmatter has `lecture: <n>`. The PDF import flow writes it. A "mark as lecture" action adds it to an existing note. Nothing is inferred from file names or folder position.
- The system adds only these folders to a course: `Concepts/`, `Study/`, `Mock Exams/`, `.study/`.

```text
Logic and Computability/                  course folder; also a valid workspace root
  .course.json
  01 Propositional Logic.md               lecture: 1 in frontmatter
  01 Propositional Logic.diagrams/
  03 Equivalence Checking.md              lecture: 3
  03 Equivalence Checking.assets/
  03 Equivalence Checking.pdf/            slide pages, source PDF
  Introduction.md                         plain note, not a lecture
  Assignments/                            untouched by the study system
  Concepts/Halting Problem.md
  Study/Halting Problem Recall.md
  Mock Exams/
  .study/attempts/01JF3K9X….jsonl         per device, see 0001
```

### Marker file

`.course.json` is pretty-printed, one key per line, so it merges as text:

```json
{
  "v": 1,
  "name": "Logic and Computability",
  "language": "en",
  "ai": false
}
```

`ai` is the opt-in from #290 and defaults to `false`. `language` is fixed per course, because German material needs it named in the prompt (#285). Unknown keys are kept on write. It lives inside the workspace, so the setting travels with the course and merges across machines.

### Indexing

- `index.db` derives a `courses` table from the markers, and a note's course is the nearest ancestor folder with a marker. Deleting the database loses nothing.
- Lecture number and status come from `note_properties`, filled by `reindex_note` as for any property. `save_note` stays free of database work.
- Concepts and study items are notes found by their folder, so they are indexed like any other note.
- A folder with a marker inside another course is a second course. Nesting is not special-cased.

### Paths

All paths in `.course.json`, item references and attempts are workspace-relative and raw. Encoding happens only at the Markdown boundary, as the storage boundary says. Names with spaces are the normal case.

## Consequences

- Existing courses are adopted by adding one file. No note moves.
- Folder-per-lecture views from the brief become views in the course UI, built from the property and the sidecars.
- Source slide PDFs go to the lecture's `.pdf/` sidecar. No separate `Materials` folder.
- `Concepts/`, `Study/` and `Mock Exams/` are reserved names inside a course. A user folder with one of those names is read as study content.

## Rejected

- **Folder per lecture:** breaks the sidecar naming and needs new rename, trash and restore code.
- **A `Lectures/` subfolder:** forces a move on existing courses and adds nothing the property does not give.
- **Detecting lectures by name or position:** would misclassify `Introduction.md` and assignment notes.
- **Course settings in `index.db` or `settings.json`:** the opt-in must sync with the course, and both stay on one machine.
- **Marker as frontmatter on a `Course.md` note:** a course would depend on a note that users can rename or delete.
