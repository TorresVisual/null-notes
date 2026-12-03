# Wiki: documentation for agents and humans

## Intent

One wiki that a new contributor (human or agent) can use to learn null-notes and that stays cheap to read. It replaces the old plans and specs directories, whose rationale it absorbs.

## Goals

- Reach any feature in at most three small reads: root index, area index, feature page.
- Every feature page answers: what it is, where the code is, what must not break, why it is built that way.
- Readable by both audiences: each page opens with a plain-language summary of what the user sees and does, then the technical detail an agent needs below it.
- The repo copy and the GitHub wiki copy stay in sync without hand-editing both.

## Non-goals

- Not a front-to-back narrative guide. Pages are looked up, not read in order.
- Does not restate code; links to files.
- No generated API docs.

## Structure

- `docs/wiki/index.md`: routing table of about 10 areas, one line each saying when to read it. Doubles as the GitHub wiki `Home` page, so a human lands on an overview with the same routing an agent uses.
- `docs/wiki/<area>/index.md`: one line per feature.
- `docs/wiki/<area>/<feature>.md`: fixed template, capped near 80 lines: summary (plain language, what the user sees) · where (files) · how it works · invariants and gotchas · why (carried from the specs) · tests.
- Pages link to each other instead of repeating content.
- Proposed areas (builder may adjust): editor, ink, PDF import, storage and save path, study, mobile, CLI and agents, build and release, design system, testing.

## Two copies

`docs/wiki/` is the only place anyone edits. `scripts/sync-wiki.mjs` mirrors it to `null-notes.wiki.git` and builds `_Sidebar.md` from the indexes. The first wiki page is created once in the GitHub UI so the wiki repo exists.

## Briefs

`docs/briefs/<module>.md` is where a big module starts: what it is for and what it should do, written before it is built. A brief is the product owner's statement of intent. It stays after the module ships and is not kept up to date, so it can drift from the code. The wiki is the only description of what the app does now, and it does not link to briefs. Briefs sit outside the link check and the line cap.

## Approach

Two-level routing, over a flat folder (index too big to read every lookup) or generation from code annotations (cannot capture rationale, adds tooling).

## Done when

1. All pages are written, with specs and plans mined for the "why" first.
2. The old plans and specs directories are deleted; links in the `mobile-parity` and `e2e-verify` skills and in code comments are fixed.
3. `CLAUDE.md` and `AGENTS.md` point agents at `docs/wiki/index.md`.
4. A check fails when a page links to a file or page that does not exist.

## Left to the builder

The exact area list, how each page's file list is kept accurate, whether a stale-page check is worth building.

## Calls made by the assistant (change freely)

The 80-line cap, the template headings, the name `scripts/sync-wiki.mjs`, the link-checking test, `index.md` doubling as the wiki `Home`.
