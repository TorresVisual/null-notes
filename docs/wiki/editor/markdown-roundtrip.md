# Markdown round trip

## Summary

What you type is saved as ordinary Markdown that other tools can read. Reopening a note shows the same thing you saved.

## Where

- [extensions/index.ts](../../../src/editor/extensions/index.ts): wires `tiptap-markdown` and the pre-parse fixes (`TaskBracketFix` and others).
- Each node file in `src/editor/extensions/` carries its own `addStorage().markdown.serialize/parse`.
- [PlainText.ts](../../../src/editor/extensions/PlainText.ts), [BareTags.ts](../../../src/editor/extensions/BareTags.ts), [HtmlComment.ts](../../../src/editor/extensions/HtmlComment.ts), [SrState.tsx](../../../src/editor/extensions/SrState.tsx): keep text that would re-parse as something else, or that the HTML parser would drop.
- [roundTripHarness.ts](../../../src/editor/extensions/roundTripHarness.ts): test helper.

## How it works

There is no central serializer. `tiptap-markdown` drives it and every node supplies its own serialize and parse. A node without them serializes as escaped plain text, so a new node needs both.

Parsing goes markdown-it then ProseMirror's DOM parser, so several extensions exist only to keep text the DOM parser would swallow: block HTML comments, unclosed `<title>`-like tags in prose, bracket text that would become a link or task. Saving does not use the serializer for untouched blocks ([block saving](block-saving.md)); serialisation matters only for blocks you edit.

## Invariants and gotchas

- A node without `serialize`/`parse` silently corrupts to escaped text; use the [new-node skill](../../../.claude/skills/new-tiptap-extension/SKILL.md).
- `tiptap-markdown` eats one newline after every rendered element, which broke inline HTML; an override restores it.
- Old files with `\[x\]` task brackets are fixed before parsing.
- Paths with spaces must be URL-encoded where they enter Markdown, and only there.
- Serialisation must be idempotent: saving a loaded note twice yields the same text.

## Why

Notes are plain `.md` so they stay portable and mergeable; the editor adapts to Markdown, not the reverse. Per-node serializers keep each feature's format next to its code.

## Tests

[markdownRoundTrip.test.ts](../../../src/editor/extensions/markdownRoundTrip.test.ts), [markdownIdempotence.test.ts](../../../src/editor/extensions/markdownIdempotence.test.ts), [splitRoundTrip.test.ts](../../../src/editor/extensions/splitRoundTrip.test.ts). `NULL_NOTES_MD_CORPUS=<dir> npm test` adds a corpus idempotence check.
