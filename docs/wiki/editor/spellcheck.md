# Spellcheck

## Summary

Misspelt words get a squiggle in the rich editor, in German or English, with suggestions and "add to dictionary" in a context menu. Code, maths, diagrams, tags and link targets are never underlined. A note's `lang` property picks its language.

## Where

- [Spellcheck.ts](../../../src/editor/extensions/Spellcheck.ts), [SpellMenu.tsx](../../../src/editor/SpellMenu.tsx).
- [spellClient.ts](../../../src/lib/spellClient.ts), [spellTokens.ts](../../../src/lib/spellTokens.ts).
- [spell.rs](../../../src-tauri/src/commands/spell.rs) and `src-tauri/dictionaries/` (`de`, `en`, `tech.txt`).

## How it works

Native WebView checking is forced off on the rich editor. The `Spellcheck` extension tokenises prose, asks the Rust backend (Hunspell) which words are wrong, and draws decorations. The `lang` frontmatter property chooses the dictionary, falling back to the `spellcheckLanguage` setting. The personal dictionary is `spellcheckWords` in `settings.json`. `tech.txt` holds CS terms.

## Invariants and gotchas

- A new node that renders non-prose text must be added to `NON_PROSE_NODES` (or `NON_PROSE_MARKS`) in `Spellcheck.ts`, or it is underlined.
- The spellcheck attribute is inherited by descendants, so nodes set `spellcheck="false"` to carve themselves out.
- The Source `<textarea>` still uses native checking.
- `de.*` is GPL-2.0/3.0 (igerman98), `en.*` MIT/BSD; licence texts sit beside them.

## Why

The WebView's checker underlines every identifier and `\alpha`, and cannot follow a per-note language, so the app draws its own from bundled dictionaries.

## Tests

[spellcheck.test.ts](../../../src/editor/extensions/spellcheck.test.ts), [spellcheckSquiggles.test.ts](../../../src/editor/extensions/spellcheckSquiggles.test.ts), [spellTokens.test.ts](../../../src/lib/spellTokens.test.ts), [spellcheckLanguage.test.tsx](../../../src/editor/spellcheckLanguage.test.tsx). Run: `npm test`; `cargo test` for the backend.
