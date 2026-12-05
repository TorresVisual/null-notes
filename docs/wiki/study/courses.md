# Courses

## Summary

A course is a folder holding a `.course.json` marker. Lectures are ordinary notes directly in that folder whose frontmatter has `lecture: <n>`. The app lists courses in the workspace tree (a mark on the folder, the lecture number on each lecture row) and in the Courses overview dialog, opened from the rail. A course can be created and lectures added from the `nullnotes` CLI, and a new lecture from the course folder's New lecture menu item. Import lecture PDF on the same menu runs the PDF import into a new lecture and keeps the slides as `<Lecture>.pdf/source.pdf` ([useImportLecture.ts](../../../src/hooks/useImportLecture.ts), `store_source_pdf`); progress and failure show as toasts. The overview's paperclip button copies any file into `<Lecture>.pdf/materials/` (`attach_material`, never overwriting: `name 2.ext`), and the files are listed under the lecture; `list_courses` reads them from disk, not the index. The import asks for slide anchors: each slide (PDF page, blank ones included) opens with a `<!--sN-->` comment, kept by `HtmlComment`, and `[[Lecture 03#s12]]` jumps to the block after it (`highlightHeading` falls back to anchors). Slides with no usable text (blank, or under 20 non-space characters: a mostly-figure slide) are listed by anchor in the lecture's `flagged_slides` property (`flagged_slides` on `PdfMarkdownImport`); nothing is written into the body for them, so the draft stage must flag rather than fill them.

## Where

- [course.rs](../../../src-tauri/src/course.rs): marker parsing, `course_of`, `lecture_of`.
- [db/courses.rs](../../../src-tauri/src/db/courses.rs): the `courses` and `lectures` tables, `overview`, `next_lecture_number`.
- [commands/course.rs](../../../src-tauri/src/commands/course.rs): `create_course`, `create_lecture`, `list_courses`.
- [CourseOverview.tsx](../../../src/components/CourseOverview.tsx): the dialog.
- [TreeNode.tsx](../../../src/components/TreeNode.tsx) and [useCreateLecture.ts](../../../src/hooks/useCreateLecture.ts): the tree mark and New lecture.
- [courses.e2e.ts](../../../e2e/specs/courses.e2e.ts): create a course and lecture through the compiled app.
- ADR: [0002](../../adr/0002-course-layout.md).

## How it works

`create_course` makes the folder and writes a pretty-printed `.course.json` (`v`, `name`, `language`, `ai: false`) through `write_atomic`. `create_lecture` refuses a folder without a marker, takes the next lecture number unless one is given, and creates a note with `lecture: <n>` through the normal property-writing path.

The index is derived. Scanning a workspace turns each marker into a `courses` row, and `reindex_note` turns `lecture: <n>` into a `lectures` row for the nearest ancestor course. `save_note` does no database work here either. The overview and tree read these tables through `list_courses`; where that command is unavailable (Null IDE) the tree shows no courses.

CLI: `nullnotes course create <PARENT> <NAME> [--language <CODE>]` and `nullnotes lecture create <COURSE> <TITLE> [--number <N>]`.

## Invariants and gotchas

- A folder with a marker is a course even when the marker is blank or broken.
- Code in slides is pseudocode unless the marker's optional `codeLanguage` says otherwise (default `pseudocode`; `language` is the prose language). Import tags bare fences with it (`tagFences` in [courseCode.ts](../../../src/lib/courseCode.ts)); a `Pseudo` button on each code block in a course note flips it between `pseudocode` and `codeLanguage`. Pseudocode is in neither the run nor the format list, so no code tool touches it.
- AI output is a draft ([draft.rs](../../../src-tauri/src/ai/draft.rs)): `status: draft` in frontmatter, every generation kept as `<Note>.versions/vNNNN.md` (a sidecar, so it renames, moves and trashes with the note). `submit` replaces the note only if it is missing or still byte-identical to the last version and `draft`; approved, hand-edited and plain notes are kept and the new text lands only as a version. `approve_draft` flips `draft` to `approved`, the only way out of draft. Edits to a draft go through `noteSaving` like any note.
- A note with `status: draft` shows a bar with Review draft ([DraftReview.tsx](../../../src/components/DraftReview.tsx)). Sections are the runs opening with a slide anchor ([draftSections.ts](../../../src/lib/draftSections.ts)); each sits beside the slides it cites (the note named by the draft's `slides` property, set by `lecture::generate`) or beside the same section of the version before the latest generation. Approve is per session and persists nothing; Approve note calls `approve_draft` once every section is approved. Reject puts the previous version's section back (or drops a new one) through the note buffer's `saveNote`, and first records the pre-reject text as a version (`record_draft_version`) unless it is already the latest. A trailing warning or question callout belongs to the last section, so rejecting that section removes it.
- Lecture status is the `lecture` property only; nothing is inferred from file names or position.
- `index.db` holds nothing about courses that files do not: deleting it loses nothing.
- The pending-draft and outdated counts in the overview are placeholders (0) until the generation work lands.

## Why

Keeping a course a plain folder and a lecture a plain note means sidecars, rename, trash and sync already work, and a course can be opened as a workspace of its own.
- `ai::fidelity::check(slides, note, flagged)` is the deterministic fidelity layer: per unflagged slide it reports `NoSection` (no section cites it) or, against the sections that cite it, missing numbers, `$…$` formulas (whitespace-insensitive), code identifiers (snake_case, camelCase, `call(`; language fences and inline code only) and bold terms (case-insensitive). Pseudocode fences are checked for numbers only, so reworded pseudocode is not a finding. Sections follow `draftSections.ts`. Spelled-out numbers ("seven" for 7) are reported; semantic checks are a later layer.
- `ai::judge::judge(ai, slides, note, flagged, images)` is the semantic layer: one model run per section, with the cited slides' text and PNGs (`Provider::generate_with_images`; `ClaudeCli` sends a stream-json turn, system prompt `judge.md`). Findings are `contradiction`/`invention`/`omission`, each with a slide anchor and a `low`/`medium`/`high` severity, most severe first; text under `<!--src:ai-->` is judged only for contradiction and factual error. It takes text and returns findings, never a path, so it cannot edit a note. Output citing a slide outside its section is refused. Slide PNGs are not rendered yet, so the review runs it on text only.
- `ai::diagram::convert(ai, png, image_ref)` redraws one figure as Mermaid (`image_to_mermaid` command; returns the block, writes nothing). The block is `<!--src:ai-->`, a `mermaid` fence and a "Draft diagram" callout embedding the untouched image. Output with no known diagram header, a code fence, unbalanced brackets or an empty answer (figure does not fit Mermaid) is rejected with the reason. No UI trigger yet.
- Flags in review ([flags.rs](../../../src-tauri/src/ai/flags.rs)): `draft_flags` runs the deterministic layer when the review opens; `judge_draft` (the Run AI check button, needs the course's `ai` opt-in) adds the model layer for the session only. Each flag shows in its section with an Override toggle; a flag has a stable `key` (`layer:anchor:kind:text`). Approve note stays disabled while any flag is neither gone nor overridden. `approve_draft` re-runs the deterministic layer and refuses unresolved flags itself, then records the overridden keys as `fidelity_overrides` in the note. The judge layer is gated in the UI only: its findings are not kept, so the backend cannot recheck them.
- A note holding a draft diagram block (the `src:ai` Mermaid block plus its Draft diagram callout, found by [diagramDrafts.ts](../../../src/lib/diagramDrafts.ts)) shows a bar with Review diagram ([DiagramReview.tsx](../../../src/components/DiagramReview.tsx)): the original image beside the rendered redraw, an editable source, Save source (stays a draft) and Approve diagram, which saves a plain `mermaid` fence with the marker and callout gone. Drafts are reviewed one at a time, first in the note first.
