# PDF corpus check

## Summary

A manual pass that converts every PDF in the maintainer's own coursework folder and compares the result with the hand-written notes made from the same sheets. It finds real problems in the PDF import, such as lost sentences or equations that did not rebuild, which unit tests with small samples miss.

## Where

- [run.mjs](../../../.claude/skills/pdf-corpus-check/scripts/run.mjs): converts each PDF in `notes/exercise_sheets/` and writes the results beside them.
- [dump.rs](../../../src-tauri/src/pdf/dump.rs): the `dump_markdown` diagnostic test that does the conversion, run once per file.
- [SKILL.md](../../../.claude/skills/pdf-corpus-check/SKILL.md): the reading guide and the bar for a fix.

## How it works

`node .claude/skills/pdf-corpus-check/scripts/run.mjs` runs the ignored `dump_markdown` test once for each PDF, with the file path in `NULL_NOTES_PDF`. Output lands in `notes/exercise_sheets/.pdf-corpus-check/`. The comparison is a reader's job: open an output next to its `(Notion).md` reference and look for content loss. The references are a comparison aid, not exact fixtures.

If the folder is missing, as on a fresh clone, the script says so and exits cleanly.

## Invariants and gotchas

- Do not flag style differences such as heading depth or list markers.
- A finding earns a fix only if it affects the whole document or recurs in two or more documents. A single cosmetic miss goes to the "Filed, not fixed" list in `TODO.md`. This is the freeze policy in CLAUDE.md, and it may be lifted.
- The corpus is private coursework. Nothing under `notes/` is committed.

## Why

The pipeline is judged on real output, because a test on a clean sample does not show what a typeset sheet does. The skill automates the conversion half so the reading is the only manual step. The pipeline's own rules, and the regression policy, are in [PDF import](../pdf-import/index.md).

## Tests

Run the skill script above after touching anything under `src-tauri/src/pdf/`. For a single file, set `NULL_NOTES_PDF` and run the ignored `dump_markdown` test with `cargo test --release dump_markdown -- --ignored --nocapture` from `src-tauri/`.
