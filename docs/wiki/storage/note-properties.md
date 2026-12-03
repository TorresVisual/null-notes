# Note properties

## Summary

The block of `key: value` lines at the top of a note (frontmatter) is its set of properties: status, due date, tags, language. You can edit them in a form above the note or in the text, and tables and Bases can filter and sort by them. Editing one property never reformats the rest of the block.

## Where

- [properties.rs](../../../src-tauri/src/properties.rs): parse, `set_property`, `remove_property`, `rename_property`.
- [db/properties.rs](../../../src-tauri/src/db/properties.rs): the `note_properties` table.
- [bases.rs](../../../src-tauri/src/commands/bases.rs): `write_note_property`, `create_note_with_properties`.
- [PropertiesBlock.tsx](../../../src/components/PropertiesBlock.tsx), [PropertyValueInput.tsx](../../../src/components/PropertyValueInput.tsx): the form.
- [frontmatter.ts](../../../src/lib/frontmatter.ts): frontend reading.

## How it works

Frontmatter is the source of truth. `reindex_note` parses it and stores one JSON object per note in `note_properties` (with the YAML error if it does not parse), and feeds `tags`, links and searchable text from it. The editing functions change the frontmatter text surgically: only the lines of the edited key are replaced, so comments, key order, quoting, list style and line endings survive.

Every edit is parsed again and must yield exactly the intended properties, or it is refused. Frontmatter that does not parse is never edited.

## Invariants and gotchas

- Frontmatter is the source of truth; `note_properties` is rebuildable and filled in `reindex_note`, never `save_note`.
- Duplicate keys are a parse error (parsed through `serde_yaml_ng`'s own value type, which rejects them; `serde_json` would not).
- A note with no frontmatter gets a block created in front, using the note's line-ending style.
- A write goes through the normal save path, so the open buffer and watcher see it like any edit.
- A note's `lang` property picks its spellcheck dictionary ([spellcheck](../editor/spellcheck.md)).

## Why

Properties are user data in a plain file that other tools and Git read. Re-emitting the whole block from a parsed map would reorder keys and drop comments on every edit. The re-parse check turns a subtle YAML corner case into a refused edit instead of a silently changed value. Rejected: a database-first model, which would break the "files are the truth" promise.

## Tests

Unit tests in the `#[cfg(test)]` block of [properties.rs](../../../src-tauri/src/properties.rs); a fuzz target `properties` (`cargo +nightly fuzz run properties`, local only). Run: `cargo test`.
