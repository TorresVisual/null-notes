# Equations as LaTeX

## Summary

Equations in a converted sheet come out as LaTeX (`$...$` inline, `$$...$$` display), not as cropped pictures. They render through the editor's own maths nodes, and can be searched, edited and pasted into a prompt.

## Where

- [maths.rs](../../../src-tauri/src/pdf/maths.rs): classifies a glyph's font face (`CMMI` variable, `CMSY` relation, `MSBM` blackboard bold, `CMEX` extensible).
- [latex.rs](../../../src-tauri/src/pdf/latex.rs): face plus geometry to LaTeX; the per-symbol predicates (`is_integral`, `is_oint`, `is_radical`, `large_paren_glyph`, `bracket_glyph`).
- [extract.rs](../../../src-tauri/src/pdf/extract.rs): the per-character loop that must not erase fallback codepoints.
- [math.md](../editor/math.md): the editor nodes that display it.

## How it works

A LaTeX PDF holds no LaTeX, but each glyph knows its face and position. Smaller and off the baseline is a script; consecutive upright letters are an operator name. A maths region is a slice of the page's character row, so it bypasses layout's space synthesis and redoes it locally against `SPACE_GAP`.

TeX symbol fonts (`CMEX10`) often have no Unicode mapping, so pdfium reports a fallback codepoint: a printable letter (`Z`, `R` for an integral, `H`/`I` for a contour integral) or a control character. `extract.rs` keeps control codepoints for maths faces only; `latex.rs` then matches each against a predicate. Any maths control character no predicate claims becomes `U+FFFD` rather than leaking raw.

## Invariants and gotchas

- Codepoints are not stable across documents. Large parentheses needed three confirmed pairs (`\u{12}`/`\u{13}`, `\u{10}`/`\u{11}` with `\0`/`\u{1}`, and `\u{1a}` for the brace), plus a Private Use Area set (`\u{f8eb}` and friends) for assembled brackets. Confirm a new one by rendering the page and looking (`dump_render_page0`); never assume from an encoding table.
- Body text keeps the old collapse to `U+FFFD`: an unmapped control there is usually a ligature, and guessing the letters is unsafe.
- A footnote marker and an exponent have the same geometry. An exponent never follows terminal punctuation; that is the only separator.
- Both maths nodes set `throwOnError: false`, so a bad equation shows its own KaTeX error and nothing around it breaks.
- A list bullet shown as `U+FFFD` is a text-face gap, not a maths one; see [lists](lists.md).

## Why

The stretchy delimiters and operators were the biggest visible loss: `R` for integrals, `U+FFFD` for sums and parentheses. Quantifiers turned out to arrive as real Unicode, so only what was measured was fixed. Plain `(`/`)` is emitted, not `\left`/`\right`, because KaTeX sizes them well enough here.

## Tests

Predicate tests in `latex.rs` use synthetic `CharBox`es at each confirmed codepoint, plus one for the `U+FFFD` safety net. Real checks are `dump_markdown`/`dump_regions` in [dump.rs](../../../src-tauri/src/pdf/dump.rs) ([policy](regression-policy.md)). Run: `cargo test` from `src-tauri/`.
