# Product history and early decisions

## Summary

Why the app is shaped the way it is: the original stack and scope, the roadmap reset that bounded the PDF work, the product-completion pass, and one feature that was built and then removed. Read this to understand a decision that looks odd, not to learn a feature.

## Where

- [CLAUDE.md](../../../CLAUDE.md): the current stack and rules, which supersede anything below that differs.
- [pdf-import/regression-policy.md](../pdf-import/regression-policy.md): the freeze that came from the roadmap reset.
- [brief.md](../../brief.md): the original brief.

## How it works

The first plan scaffolded Tauri 2 with a Rust backend for all file and SQLite work and a React and TypeScript frontend that never touches the filesystem. TipTap runs in WYSIWYG mode and `tiptap-markdown` converts to plain `.md`. The index is SQLite and is rebuildable. The original tech-stack design also listed Tesseract and pix2tex for OCR, a stylus-first ink pipeline and a browser build "as a free byproduct". Of those, ink and the browser shims survived, and OCR did not (see below).

## Invariants and gotchas

- The tech-stack design is partly obsolete. There is no OCR: a typeset PDF's own text layer is read exactly. Trust [CLAUDE.md](../../../CLAUDE.md) over that document.
- The roadmap reset (August 2026) found about 120 commits in two weeks had gone to PDF refinement, because that is the one area with a feedback loop that needs no real use. It froze the corpus and closed 2D-layout reconstruction. A new bug earns work only if it loses a whole document or recurs in two or more corpus documents. A converted sheet needing three manual fixes still beat transcribing by hand.
- Phase numbers there were identity and not order. Work was re-ordered instead of renumbering, because they appear in commits and specs.
- Two reset findings were left as open decisions: collapse state serialised as `<details open>` dirties the buffer, and the editor's Notion-style blocks had no roadmap home.
- The scaffold-project-notes feature (generating a `notes/` folder inside a code repo) was removed end to end. It was old, narrow and easy to do by hand, so promoting it was dropped too. The default-templates seeding is a different feature and stayed.
- Roadmap and TODO files no longer exist. Decisions that lived there now live in these pages.

## Why

The reset named the app's identity as Notion's editor on Obsidian's storage model plus CS-coursework features. It admitted that enjoyment and learning are real goals, so they can be budgeted. It also noted the maintainer was building, not using, so daily-use priorities were guesses. That led to the "dogfood slice": a scan ignore list so a code repo can be a workspace, the editor-launch setting, code deep links and the terminal. The product-completion pass then fixed four moments of rough edges (overlay stacking, missing acknowledgments, the home summary, the scaffold removal), rather than adding features. A visible note-history feature was held back until it had its own design pass.

Sources: [foundation.md](../../plans/foundation.md), [tech-stack-design.md](../../specs/tech-stack-design.md), [roadmap-revision-design.md](../../specs/roadmap-revision-design.md), [product-completion-pass-design.md](../../specs/product-completion-pass-design.md), [remove-scaffold-notes.md](../../plans/remove-scaffold-notes.md), [file-architecture.md](../../plans/file-architecture.md) (moved the original brief to `docs/brief.md` and folded a test module inline).

## Tests

No tests cover history. The rules it produced are checked where they live: the PDF corpus check in [pdf-corpus-check.md](../testing/pdf-corpus-check.md) and the unit suite in [unit-tests.md](../testing/unit-tests.md).
