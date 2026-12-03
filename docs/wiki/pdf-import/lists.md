# Lists and sub-parts

## Summary

Exercise sub-parts written `a)`, `(a)` or `(iv)` become a numbered, nested list under their exercise, with any display equation between them staying inside it. Odd bullet symbols are recognised as bullets.

## Where

- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `list_marker`, `assign_list_numbers`, `intervening_block_indent`, `blocks_to_markdown`, `LIST_INDENT_EMS`.

## How it works

**Markers.** `list_marker` accepts bullets, digits (`1.`, `1)`), and letter or roman markers up to 4 letters, with or without parentheses, followed by whitespace. A leading `U+FFFD` followed by whitespace is a bullet.

**Numbering.** `assign_list_numbers` runs at the end of `group_blocks`. Letter markers carry no number, so it assigns them 1, 2, 3 per depth. A letter item directly continuing a digit item is forced one level deeper, because those sub-parts sit at the same x as their parent. Counters reset at a heading.

**Intervening blocks.** For each list item, `intervening_block_indent` looks at the run of non-list, non-heading blocks after it. If a deeper item follows, the whole run is indented to that depth; otherwise it stays flat.

## Invariants and gotchas

- GFM ordered lists are digits only, so `a.`/`b.` cannot be kept; auto-numbering is deliberate.
- Nesting depth is purely geometric (`LIST_INDENT_EMS`); the force-nest rule is the only exception.
- Unindented content between a parent and its nested items closes the list in CommonMark. Without the run indent, an equation became a stray block and the sub-parts became a code block.
- Same-or-shallower following items keep the run flat, or the next exercise would nest under the last.
- Known limit: a bullet between a digit item and a later unrelated lettered list does not reset the force-nest state. No corpus sheet does this.
- The `U+FFFD` bullet is really a body-sized control glyph (likely a dingbat); it is classified, never rendered as a guess.

## Why

One sheet rendered every sub-part as `1.` flat, and a numbering-only fix would still have left `(a)` indistinguishable from the sheet's own `1.` to `6.`. Reusing `ordered`, `number` and `depth` meant no new fields on `Marker` or `Block::ListItem`.

## Tests

[layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs): bare `a) b) c)` numbering, sub-parts at the parent's x, two exercises each restarting, a heading reset, `U+FFFD` bullets, and equations kept inside a list. Run: `cargo test` from `src-tauri/`. Exercise handling after conversion: [exercise splitting](exercise-splitting.md).
