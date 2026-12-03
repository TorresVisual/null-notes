# Wiki-links, cross-references and tags

## Summary

`[[Note]]` links to another note; a missing target is shown muted. `Theorem 3.2` in text jumps to the numbered callout that carries it. `#tag` is a clickable tag that filters the sidebar. Footnotes jump between reference and definition.

## Where

- [WikiLink.tsx](../../../src/editor/extensions/WikiLink.tsx), [wikiLinkSyntax.ts](../../../src/lib/wikiLinkSyntax.ts), [wikiLinkResolve.ts](../../../src/lib/wikiLinkResolve.ts).
- [NoteLink.ts](../../../src/editor/extensions/NoteLink.ts), [LinkSource.ts](../../../src/editor/extensions/LinkSource.ts), [linkMention.ts](../../../src/editor/linkMention.ts).
- [CrossRef.ts](../../../src/editor/extensions/CrossRef.ts), [crossRefs.ts](../../../src/lib/crossRefs.ts).
- [Tag.tsx](../../../src/editor/extensions/Tag.tsx), [BareTags.ts](../../../src/editor/extensions/BareTags.ts).
- [FootnoteReference.tsx](../../../src/editor/extensions/FootnoteReference.tsx), [FootnoteDefinition.tsx](../../../src/editor/extensions/FootnoteDefinition.tsx).

## How it works

`WikiLink` is a React node view: it resolves its title against the notes store and, on click, opens the note and scrolls to a heading if one is given. `CrossRef` makes `Theorem 3.2` clickable by finding the numbered `Callout` of that type and number, in this note or any other. A tag click toggles the sidebar `tagFilter`. Footnote jumps retry across a bounded number of frames because the target may not be in the DOM yet.

Link extraction, backlinks and rename rewriting are backend work; see [storage](../storage/index.md).

## Invariants and gotchas

- A wiki-link needs React, so tests mount through `useEditor`/`EditorContent`.
- Tags and link targets are excluded from [spellcheck](spellcheck.md).
- Note embeds claim a leading `!` before this rule ([embeds](note-embeds.md)).
- On disk it is still `[[Title]]`, readable in any editor.

## Why

Wiki-links give notes an Obsidian-style graph while the file stays plain text. Cross-references serve CS and maths notes that cite numbered results.

## Tests

[WikiLink.test.tsx](../../../src/editor/extensions/WikiLink.test.tsx), [NoteLink.test.tsx](../../../src/editor/extensions/NoteLink.test.tsx), [crossRef.test.ts](../../../src/editor/extensions/crossRef.test.ts), [Footnote.test.tsx](../../../src/editor/extensions/Footnote.test.tsx), [wikiLinkSyntax.test.ts](../../../src/lib/wikiLinkSyntax.test.ts). Run: `npm test`.
