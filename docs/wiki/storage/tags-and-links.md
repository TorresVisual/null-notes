# Tags, backlinks and outgoing links

## Summary

`#tags` in a note appear in a sidebar tag browser. A "linked from" panel under a note lists the notes that link to it. An outgoing-links panel lists what the note links to, which links point nowhere, and which existing notes it mentions without linking.

## Where

- [notes.rs](../../../src-tauri/src/commands/notes.rs): `extract_tags`, `extract_links`, `list_tags`, `notes_with_tag`, `rename_tag`, `backlinks_for*`, `unlinked_mentions_for_with_context`, `graph_links`.
- [BacklinksPanel.tsx](../../../src/components/BacklinksPanel.tsx), [OutgoingLinksPanel.tsx](../../../src/components/OutgoingLinksPanel.tsx).
- [outgoingLinks.ts](../../../src/lib/outgoingLinks.ts), [noteLinks.ts](../../../src/lib/noteLinks.ts), [wikiLinkResolve.ts](../../../src/lib/wikiLinkResolve.ts).

## How it works

**Index side.** `reindex_note` extracts tags and wiki-link targets and replaces that note's rows in `note_tags` and `note_links` ([search index](search-index.md)). A tag is `#word` with no space after the `#`, which separates it from a heading; fenced and inline code is stripped first so `#include` is not a tag. Matching is case-insensitive, display keeps case, and results are de-duplicated. Backlinks match a link's target title case-insensitively, like [wiki-links](../editor/wiki-links.md).

**Outgoing links** are computed in the frontend, not Rust. `lib/outgoingLinks.ts` scans the note's Markdown against the notes store, counting both `[[Title]]` wiki-links and ordinary Markdown links to a note, and reuses the editor's resolver. It runs off the keystroke path.

## Invariants and gotchas

- Two notes with the same title share one backlink target; this ambiguity predates the feature.
- `note_links` stores distinct targets without counts and without Markdown links, so it cannot answer the outgoing-links questions. The note's own text is the source.
- Tags are flat: no nested tags.
- Backlink data is only as fresh as the last reindex (2.5 s after a save).
- The tag list and backlinks panel refresh when the active note changes, not on every save: the original plan found saves fired per keystroke, and a database round-trip each time would re-render the sidebar while typing.

## Why

Folders come from the filesystem, but tags and links are relational data in note content, so they share one extraction pass and one index. The outgoing panel was built in the frontend because Markdown-link resolution exists only in TypeScript; porting it to Rust, or splitting the work, would keep two resolvers in sync for no gain.

## Tests

[BacklinksPanel.test.tsx](../../../src/components/BacklinksPanel.test.tsx), [OutgoingLinksPanel.test.tsx](../../../src/components/OutgoingLinksPanel.test.tsx), [outgoingLinks.test.ts](../../../src/lib/outgoingLinks.test.ts), extractor tests in [notes.rs](../../../src-tauri/src/commands/notes.rs). Run: `npm test`, `cargo test`.
