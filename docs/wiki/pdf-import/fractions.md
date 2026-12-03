# Fractions

## Summary

Stacked fractions come out as `\frac{a}{b}`, including a row with several side by side, such as a contour integral of a sum of three fractions.

## Where

- [rules.rs](../../../src-tauri/src/pdf/rules.rs): `RuleBox`, rule classification.
- [extract.rs](../../../src-tauri/src/pdf/extract.rs): `extract_rules`, `PdfPageObject::Path` to `RuleBox`.
- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `reconstruct_ruled_fractions`, `reconstruct_fraction_sums`, `reconstruct_fractions`, `reconstruct_stacked_pairs`, `find_fraction_pair`.

## How it works

Passes run in this order inside `group_lines`: cases, matrices, ruled fractions, fraction sums, tables. Later, on finished lines, `reconstruct_fractions` pairs bar-less stacks.

**Ruled fractions** (preferred). pdfTeX draws each bar as a stroked line, so the bars give the term count and each term's x-span. Bars on one y form a band. The denominator row is the one whose characters lie inside the bar spans; the baseline row (`+`, `dz,`) lies outside them, even when it sits closer to the bar. Characters bucket into spans, each fraction is built with `latex::to_latex`, and fractions splice into the baseline row in x order.

**Fraction sums** (no rules) guess the term count from `+`/`-` connectors and split by the widest gaps. **Bar-less pairs** use vertical stacking and overlap.

## Invariants and gotchas

- If any numerator or denominator character is out of every span (plus `SPAN_SLACK_EMS`), the whole band bails and the rows pass through. Half-reconstructed maths is worse than none.
- A full-width page rule contains every prose row's x-range, so a bar wider than `MAX_BAR_WIDTH_RATIO` (0.9) of the content is ignored. The first design wrongly said no filter was needed.
- Pages with more than `MAX_RULES_PER_PAGE` (200) rules yield none; that is a chart, not fractions.
- `group_lines(chars)` is `group_lines_with_rules(chars, &[])`, so rule-free input behaves exactly as before.
- Nested fractions are not reconstructed.
- A guard (below) rejects a delimiter-flanked pair, so a `\binom` vector is not read as a fraction; see [matrices and cases](matrices-and-cases.md).
- A triple integral's subscript row can still be misread as a denominator; unfixed.

## Why

Of ten fractions on one real sheet only five were rebuilt, all misses on multi-fraction rows. The baseline guard only accepted `+`/`-`, and gap ranking cannot split terms of very unequal width. Widening the guard would just fail one step later; the PDF states the answer outright in its drawn bars. The older passes stay for producers that draw no rules.

## Tests

[rules.rs](../../../src-tauri/src/pdf/rules.rs) unit tests (line, rectangle, Bezier, vertical, thick, overflow); [layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs) with the real three-bar shape, the denominator-versus-baseline case and the no-rules identity. `dump_rules` in [dump.rs](../../../src-tauri/src/pdf/dump.rs) is the probe. Run: `cargo test` from `src-tauri/`.
