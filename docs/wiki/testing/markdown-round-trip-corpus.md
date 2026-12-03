# Markdown round-trip corpus

## Summary

Checks that a note read into the editor and written back comes out the same, both for the cases this project has already broken and, optionally, for a folder of real notes. A round trip that changes the text would silently rewrite the user's notes, so these tests guard the most important promise of the editor.

## Where

- [markdownRoundTrip.test.ts](../../../src/editor/extensions/markdownRoundTrip.test.ts): one test per fixed bug, each named after its issue.
- [roundTripHarness.ts](../../../src/editor/extensions/roundTripHarness.ts): the shared `roundTrip()` helper that runs Markdown through the editor and back.
- [markdownIdempotence.test.ts](../../../src/editor/extensions/markdownIdempotence.test.ts): the corpus check, skipped unless `NULL_NOTES_MD_CORPUS` is set.
- [blockSource.corpus.test.ts](../../../src/editor/blockSource.corpus.test.ts): the same corpus option for the block-by-block save path.

## How it works

`roundTrip(source)` parses Markdown into the editor and serialises it again. A test asserts that the output equals the input, or is one of a set of equivalent forms where the serialiser may legitimately differ. When `NULL_NOTES_MD_CORPUS` points at a folder, the idempotence test reads every `.md` in it and checks that a second round trip changes nothing.

## Invariants and gotchas

- A regression test names its issue number. When a round-trip bug returns, add a case beside the old one rather than a new file.
- The corpus is the user's own notes, so it is never committed. Point the variable at a local folder.
- A corpus failure means a note's text would change on save. Treat it as data loss, not as a style difference.
- Formatting differences that are harmless (such as a list marker) are accepted in the expected output, not hidden in the harness.

## Why

The editor is a rich view over plain Markdown files. Each bug found so far was a case where the editor silently changed the text, so the fix is pinned as an exact expectation. The corpus option covers the cases nobody has written down yet. The save rules that depend on this are in [block saving](../editor/block-saving.md) and [Markdown round-trip](../editor/markdown-roundtrip.md).

## Tests

Run `npm test` for the fixed cases. Run `NULL_NOTES_MD_CORPUS=<dir> npm test` to add the corpus check. On PowerShell use `$env:NULL_NOTES_MD_CORPUS = "<dir>"` first.
