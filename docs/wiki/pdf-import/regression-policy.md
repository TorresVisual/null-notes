# Frozen pipeline and regression policy

## Summary

The conversion code is finished except for exercise splitting. New bugs are fixed only when they lose a whole document or hit several sheets; the rest are written down and left.

## Where

- [src-tauri/src/pdf/CLAUDE.md](../../../src-tauri/src/pdf/CLAUDE.md): the rules, short form.
- [golden.rs](../../../src-tauri/src/pdf/golden.rs), `src-tauri/tests/pdf_golden/`: expected Markdown for each corpus sheet.
- [dump.rs](../../../src-tauri/src/pdf/dump.rs): `#[ignore]`d diagnostics driven by `NULL_NOTES_PDF`.
- `notes/exercise_sheets/`: the ten corpus PDFs (gitignored).

## How it works

Set `NULL_NOTES_PDF_DIR` and `golden.rs` converts each sheet and diffs against `pdf_golden/`. `NULL_NOTES_PDF_UPDATE=1` regenerates; commit the golden diff with the fix that caused it. Without the variable the test skips, which is what CI does.

To judge a bug, run a diagnostic from `src-tauri/`: `dump_markdown` (output), `dump_lines` and `dump_line_pieces` (row grouping), `dump_chars_near` (raw glyph geometry), `dump_regions` (maths), `dump_render_page0` (look at the page), `dump_rules`.

## Invariants and gotchas

- A bug earns work only if it is whole-document (silent prose loss, mid-word tearing) or recurs across two or more corpus sheets. Single-sheet cosmetic bugs go under "Filed, not fixed" in `TODO.md` and are left.
- "Recurs" means one root cause, not two similar symptoms.
- Adding a corpus sheet is a deliberate decision.
- 2D layout reconstruction is closed: matrices, `cases`, stacked fractions, operator limits, tables and ruled fractions. Anything else is glyph-order text.
- Every bug so far was invisible in synthetic fixtures; always read real output.
- Only `exercises.rs` may still change. It works on assembled Markdown because an exercise spans pages while blocks exist per region.
- The `pdf-bug-triager` agent applies this bar.

## Why

Each fix was found by comparing output with hand-made reference transcriptions of the sheets, and each exposed the next. The pipeline had to stop somewhere. Fixes stayed narrow: guards over a new algorithm, a constant retuned to a measured 0.4 rather than a planned 0.6, and codepoints confirmed by rendering, never assumed.

## Tests

`cargo test` from `src-tauri/` runs the pdfium-free unit suites. With the corpus: `$env:NULL_NOTES_PDF_DIR = "<dir>"; cargo test pdf_corpus_matches_golden` (PowerShell). Diagnostics: `$env:NULL_NOTES_PDF = "<file.pdf>"; cargo test dump_markdown -- --ignored --nocapture`.
