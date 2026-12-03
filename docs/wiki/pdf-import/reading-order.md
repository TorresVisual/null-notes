# Reading order and page furniture

## Summary

Two-column handouts read left column then right, not line by line across both. Page numbers ("3", "Seite 3 von 10") at the top or bottom of a page are dropped instead of showing up as stray paragraphs.

## Where

- [columns.rs](../../../src-tauri/src/pdf/columns.rs): `segment_regions`.
- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `strip_page_furniture`, `PAGE_FURNITURE_MIN_GAP`.
- Tests: [columns_tests.rs](../../../src-tauri/src/pdf/columns_tests.rs), [layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs).

## How it works

**Columns.** `segment_regions(chars)` returns regions in reading order, called once per page before layout. Each region goes through the unchanged layout pipeline and the Markdown is joined. A band split finds where full-width rows change to column-width rows; a column split finds a vertical gutter no character crosses, crossed by many row baselines on both sides. Recursion is capped at 3 columns. Drawn rules go to the region they overlap most.

**Furniture.** After `merge_extensible_rows`, only the topmost and bottommost row of a region are candidates. A row is dropped only if its whole text is a page-number shape (`3`, `- 3 -`, `Seite 4`, `Page 3 of 10`, `3/10`) and it is isolated from its neighbour by more than `PAGE_FURNITURE_MIN_GAP` font sizes.

## Invariants and gotchas

- A single-column page yields exactly one region, so old behaviour is a special case of the new path.
- Bias toward under-detection: when unsure, return the whole page. A missed column is the familiar garble; a false split corrupts a page that worked.
- A stacked fraction's gap (2 to 3 rows) and a centred equation must not read as a gutter; the many-rows-both-sides rule guards that.
- Both furniture checks are needed. Pattern alone would eat a short real line; isolation alone would eat a short last paragraph.
- Not handled: unequal-width columns, more than 3 columns, repeating running headers (no cross-page comparison), footers straddling two regions.

## Why

Footers had twice corrupted maths reconstruction by landing inside a row-search window; those were patched by bounding the window. Recognising the footer fixes the cause. Both passes are pure geometry, to stay testable without pdfium ([structure](pipeline-structure.md)).

## Tests

Synthetic cases cover one region for single column, two columns left before right, header above columns, and the negative fraction and equation cases. Run: `cargo test` from `src-tauri/`. No multi-column PDF exists in the corpus, so real-document checks are still owed.
