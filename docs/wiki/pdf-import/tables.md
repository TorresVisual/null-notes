# Tables

## Summary

A table in the PDF becomes a Markdown table, with wrapped cells joined into one cell. Without this, every row collapsed into one run-on paragraph.

## Where

- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `reconstruct_tables`, `try_table_at`, `table_gutters`, `split_row_into_cells`, `Inline::TableRow`, `Block::Table`.
- Constants: `TABLE_MIN_GUTTER_EMS`, `TABLE_MIN_ROWS`, `TABLE_MIN_FILL_RATIO`, `TABLE_MATHS_GUARD_RATIO`.

## How it works

Detection runs on raw rows inside `group_lines`, because by the time a `Line` exists the per-character x-positions are gone. Character intervals across a window of rows are merged; the gaps left are cell boundaries. The window grows row by row from a 2-row seed: a row filling most cells is a new logical row, a row with content in exactly one cell continues the cell above, and a row crossing a gutter or too sparse ends it. A candidate needs at least 2 rows and 2 columns with most slots filled; otherwise the rows go back to normal paragraph handling.

Each row travels as one `Line` holding `Inline::TableRow(cells, is_first_row)`. Rendering is GFM with a delimiter row, and `|` in a cell is escaped. `tiptap-markdown` already round-trips that form.

## Invariants and gotchas

- Both seed rows must independently show 2 or more filled cells. Two unrelated lines of different length can otherwise leave a false gutter.
- A wrapped cell's continuation folds into its anchor row, so the gap to the next row is irregular. `group_blocks` would read that as the end of the table, so `is_first_row` marks where a table starts.
- A centred header over left-aligned data with narrow columns can still make the seed gutters wrong. Known, unfixed.
- A table spanning pages becomes one table per page. A repeated header is correct, not a duplicate.
- Maths that merely looks aligned (binomial pairs, `cases`, vectors) must not become a table; see the guard in [matrices and cases](matrices-and-cases.md). This hit 9 of 10 corpus sheets before the guard.
- Ruled-table borders are invisible to this pass (text geometry only).

## Why

Detecting at the row stage and carrying the table as an `Inline` kept `group_lines`'s signature and its roughly 40 direct test callers unchanged. A separate `table.rs` was rejected: detection calls back into `group_lines`' tail and `build_line`, which would be a circular dependency. Missing a table reproduces the known collapse, while a false positive corrupts content that worked, so every threshold leans conservative.

## Tests

[layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs): simple table, one wrapped cell, too-sparse run, indented list items that must not match, and maths-heavy windows that must be rejected. Run: `cargo test` from `src-tauri/`.
