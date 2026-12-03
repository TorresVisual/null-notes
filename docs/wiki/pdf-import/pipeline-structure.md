# Pipeline structure and pdfium rules

## Summary

Converting a PDF reads the text the PDF already contains, rebuilds the document's structure (headings, paragraphs, lists, code, tables, equations) and writes Markdown. Nothing is recognised from pixels.

## Where

All under [src-tauri/src/pdf/](../../../src-tauri/src/pdf/CLAUDE.md):

- [extract.rs](../../../src-tauri/src/pdf/extract.rs): pdfium to `CharBox`, images, rules. Plumbing only.
- [columns.rs](../../../src-tauri/src/pdf/columns.rs): splits a page into regions ([reading order](reading-order.md)).
- [layout.rs](../../../src-tauri/src/pdf/layout.rs): rows, lines, blocks, Markdown. All the judgement.
- [maths.rs](../../../src-tauri/src/pdf/maths.rs), [latex.rs](../../../src-tauri/src/pdf/latex.rs): [equations](maths-glyphs.md).
- [rules.rs](../../../src-tauri/src/pdf/rules.rs): drawn-line geometry ([fractions](fractions.md)).
- [ligatures.rs](../../../src-tauri/src/pdf/ligatures.rs), [renderer.rs](../../../src-tauri/src/pdf/renderer.rs), [dump.rs](../../../src-tauri/src/pdf/dump.rs) (diagnostics).

## How it works

Per page: `extract` yields `CharBox`es (character, face, position, size). `columns::segment_regions` cuts them into regions. Per region, `layout` groups rows, runs the reconstruction passes (page furniture, cases, matrices, ruled fractions, fraction sums, tables), builds lines, groups blocks, numbers lists, then renders Markdown. Regions and pages are concatenated.

## Invariants and gotchas

- `layout.rs`, `columns.rs` and `rules.rs` must not depend on pdfium. CI skips the `#[ignore]`d pdfium tests and has no corpus, so a pdfium-free module is the only part CI tests. Judgement goes in `layout`, plumbing in `extract`.
- Use `loose_bounds()`, never `tight_bounds()`: ink extent makes space detection fire after every comma.
- pdfium injects synthetic characters (CR/LF, spacing markers) with font size 1.0, zero bounds and an empty font name. Drop them, or a row's median size collapses and the page shreds.
- pdfium binds once per process. A second `bind_pdfium()` answers `PdfiumLibraryBindingsAlreadyInitialized`; that is success (`Pdfium::default()`), not "pdfium not found". Binding is also serialised by a lock, because a first-bind race aborts the process.
- Take rule geometry from `bounds()`, not `segments()` (object space).
- No `unwrap` or `expect` outside tests.

## Why

`extract` makes no decisions so that every decision is testable on synthetic `CharBox` input. Bugs found so far were invisible in synthetic fixtures, hence the real-document [regression policy](regression-policy.md).

## Tests

[layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs), [columns_tests.rs](../../../src-tauri/src/pdf/columns_tests.rs). Run: `cargo test` from `src-tauri/`.
