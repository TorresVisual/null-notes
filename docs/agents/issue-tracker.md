# Issue tracker: GitHub Issues

Bugs and features are tracked as GitHub Issues on `TorresVisual/null-notes`
(IDE-side items on `TorresVisual/null-ide`). `docs/ROADMAP.md` holds the
reasoning and Definitions of Done.

## When a skill says "publish to the issue tracker"

Use the `exec:file-issue` skill: it
investigates the codebase for context, asks the user to clarify anything
ambiguous, drafts title/body/labels for review, then files with
`gh issue create`. Don't file straight from a raw note without going through
it — a note filed as-is often can't be acted on by a session that starts
cold.

## When a skill says "fetch the relevant ticket"

`gh issue view <number> --repo TorresVisual/null-notes` (or `null-ide` for
IDE-side tickets).
