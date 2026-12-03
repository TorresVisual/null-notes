# Wiki link check

## Summary

A test that fails when a wiki page links to a page or file that does not exist, or when a page grows past about 100 lines. The wiki is meant to be read in three small steps, so a dead link or an oversized page breaks that promise.

## Where

- [wiki.test.ts](../../../src/lib/wiki.test.ts): the checker and its tests, including one that runs it over `docs/wiki/`.
- [TEMPLATE.md](../TEMPLATE.md): the page template the cap is written for.
- [docs/design/wiki.md](../../design/wiki.md): the design for the wiki.

## How it works

`wikiProblems(root)` walks every `.md` under the folder. It reports any file over 100 lines, and any Markdown link whose target cannot be read from disk. External links (with a scheme) and same-page anchors are skipped. Anchors after a file path are dropped before the file is checked, so a link to a section passes when its page exists.

## Invariants and gotchas

- Link to files, not folders. A folder link reads as broken because the checker reads it as a file.
- The checker does not verify that an anchor exists in the target page.
- The template asks for about 80 lines, and the test allows 100. Aim for the template's limit; the test is the backstop.
- Link paths are decoded with `decodeURI`, so a file name with a space must be written as `%20`.

## Why

Pages are looked up, not read in order, so a link that goes nowhere costs a reader more than a missing page would. A line cap keeps each page short enough to read in one pass. A test is used rather than a manual review because the wiki is written by agents and humans in many commits. The design is in [docs/design/wiki.md](../../design/wiki.md).

## Tests

Run `npx vitest run src/lib/wiki.test.ts`. It also runs as part of `npm test`, so a failing link fails the normal test run.
