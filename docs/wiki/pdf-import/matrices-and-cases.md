# Matrices, vectors and piecewise cases

## Summary

A column vector, a small matrix or a piecewise definition (`H(t-b) = { 1 for t >= b, 0 otherwise`) becomes one `pmatrix` or `cases` block, not several lines of loose fragments.

## Where

- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `reconstruct_cases`, `reconstruct_matrices`, `matrix_bracket_row`, `is_delimiter_only_line`, `try_table_at`, `find_fraction_pair`.
- [latex.rs](../../../src-tauri/src/pdf/latex.rs): `bracket_glyph`, `is_cases_brace`, `large_paren_glyph`.

## How it works

Both passes find a row holding only the tall bracket or brace glyph (leading prose allowed). Content rows are the rows inside the bracket's x-span. The prefix (`v(x,y) =`) is vertically centred, so its row sits between the content rows; it can supply text before, between and after brackets. Columns come from `table_gutters`, reused from tables. Output is `before \begin{pmatrix} a & b \\ c & d \end{pmatrix} after`.

Generalised since: assembled brackets (two stacked glyph pieces from the font; stray bracket pieces are stripped wherever they land), a prefix row that is also a content row, and several independent brackets on one line (alternating open/close, one slice each).

**Guards.** Before positive reconstruction existed, maths was misread as other things. `try_table_at` rejects a candidate whose maths coverage reaches `TABLE_MATHS_GUARD_RATIO`, and `find_fraction_pair` rejects a pair flanked by a large delimiter.

## Invariants and gotchas

- The ratio is 0.4, not the planned 0.6: real `cases` conditions measured about 43% to 50%, because words like "für" stay out of maths runs.
- Any big-operator character in a content row rejects the whole match.
- Only round brackets are mapped, so output is always `pmatrix`. Other styles need a newly confirmed codepoint.
- Open: a different delimiter codepoint set, and a delimiter sharing a row with label text, still fool the fraction guard ([fractions](fractions.md)).
- Closed by [policy](regression-policy.md): this is the complete set of 2D layouts. No augmented or nested matrices.

## Why

Cases first, then matrices, run before ruled fractions and tables so each claims its rows before a generic pass misreads them (a bar inside a `pmatrix` is never seen). Reuse of `table_gutters` avoids a new column algorithm; its cross-row consistency stops a wide expression's operator spacing being taken for a column gap.

## Tests

[layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs) with real captured coordinates (not the `set()` helper, which lacks real gap proportions). Matrices with more than one column were verified with `pdflatex`-compiled fixtures, since a PDF library never emits these glyphs. Run: `cargo test` from `src-tauri/`.
