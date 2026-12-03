# Note embeds

## Summary

Write `![[Note]]` or `![[Note#Heading]]` alone on a line and that note, or just that section, appears inline, read-only, under a header that links to the source. Edit it in the source note. A missing note, missing heading or circular embed shows a placeholder.

## Where

- [NoteEmbed.tsx](../../../src/editor/extensions/NoteEmbed.tsx), [NoteEmbedView.tsx](../../../src/editor/extensions/NoteEmbedView.tsx), [EmbedChainContext.ts](../../../src/editor/extensions/EmbedChainContext.ts).
- [embedSyntax.ts](../../../src/lib/embedSyntax.ts): parsing and formatting.
- [wikiLinkSyntax.ts](../../../src/lib/wikiLinkSyntax.ts): shared with [wiki-links](wiki-links.md).

## How it works

A block atom node with `title` and `heading` attrs. Its markdown parse rule runs before the wiki-link rule and claims the `!`; serialize writes `![[title#heading]]`. The view fetches the target, slices from the matching heading to the next heading of the same or higher level (fence-aware), and renders it in a nested read-only editor built from `extensionsFor(path)`, so maths, callouts, code, tables and ink look as in the source. Title lookup matches wiki-links (case-insensitive). It refetches on `workspace-changed` for the target and on in-app saves, ignoring our own-write echo.

## Invariants and gotchas

- Only recognised when `![[…]]` is the whole paragraph; inline mid-sentence it stays text.
- Cycles: a visited-path chain travels through React context; a target already in the chain, or depth past a small cap, renders "circular embed".
- The nested editor is keyed on the markdown, so changed source remounts it; calling `setContent` from an effect hit the flushSync-from-effect problem.
- The wrapper has `spellcheck="false"`.
- Backlinks count an embed and renames keep the `!`; the backend `extract_links` handles it.
- Nothing new is stored on disk.

## Why

Reusing a definition or worked example without copy-paste drift. `![[ ]]` does not render on GitHub (raw text shows, as wiki-links do) but Markdown has no transclusion, so no portable form exists. A nested read-only TipTap editor was chosen over markdown-it static HTML (cannot draw the custom nodes revision sheets use) and over copying nodes into the host (not read-only, not lossless). Out of scope: block refs, non-note files, live queries, in-place editing.

## Tests

[NoteEmbed.test.tsx](../../../src/editor/extensions/NoteEmbed.test.tsx), [embedSyntax.test.ts](../../../src/lib/embedSyntax.test.ts). Run: `npm test`.

Absorbed: `note-embeds` spec and plan.
