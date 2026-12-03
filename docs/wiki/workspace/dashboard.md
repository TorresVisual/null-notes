# Home dashboard

## Summary

When no note is open, the main pane shows Home: what you were working on, recently changed notes, open tasks, cards due for review, and Git status. A one-line summary above them reads like "2 tasks open, 1 card due, 3 unpushed." `Ctrl+H` shows Home without closing your tabs.

## Where

- [HomeView.tsx](../../../src/components/HomeView.tsx): the sections.
- [homeSummary.ts](../../../src/lib/homeSummary.ts): `buildHomeSummary`, a pure function.
- The `!activeTab` branch and the `home` command in `Layout.tsx`, and `setActiveTab(null)` in [workspace.ts](../../../src/store/workspace.ts).
- Phone version: [home-and-review.md](../mobile/home-and-review.md).

## How it works

Home is not an overlay. The main pane already branched on "no active tab", and that branch now renders `HomeView`. The `home` command only clears the active tab, so open tabs stay and any tab click leaves Home. Every section reads data that is already tracked, with no new table or command:

- **Continue**: up to 5 open tabs, newest first.
- **Recent**: up to 5 notes by `updatedAt`. The same note may appear in both lists.
- **Tasks**: open-task count and up to 5 tasks, with "View all" opening the task view.
- **Study**: due cards.
- **Git**: hidden outside a repository. Otherwise "N ahead, M behind", "N unpushed" or "Up to date". It is display only.

`buildHomeSummary` gives one clause per non-zero count, joined by commas. With nothing to report it says "Nothing outstanding right now." outside a repository and "Nothing outstanding — everything's up to date." inside a clean one.

## Invariants and gotchas

- The Home command must not close tabs. It only changes which one is active.
- Do not de-duplicate Continue against Recent. Removing a note from one list makes the list resize while its tab is still open.
- A Git clause appears only when there is something to say, and the "up to date" claim is never made for a non-repository.
- `Ctrl+H` is a View menu item in `lib.rs`. Check for collisions before adding another accelerator.

## Why

The app used to open to a one-line "select a note" message, with no view of the workspace as a whole. Reusing the empty-pane branch meant no new view-state flag. A fixed section order with no reordering or pinning kept this a read-only capstone over data other features already compute. The summary line exists because five headers with no relation drawn between them did not tell you what mattered. A dedicated Git panel was left out.

Sources: [workspace-dashboard-design.md](../../specs/workspace-dashboard-design.md), [workspace-dashboard.md](../../plans/workspace-dashboard.md), [home-narrative.md](../../plans/home-narrative.md), [product-completion-pass-design.md](../../specs/product-completion-pass-design.md) (WS4). The spec's disabled Study card was replaced when spaced repetition landed.

## Tests

- `npx vitest run src/components/HomeView.test.tsx src/lib/homeSummary.test.ts src/store/workspace.test.ts`.
- [home-dashboard.e2e.ts](../../../e2e/specs/home-dashboard.e2e.ts): a workspace restored with no tabs lands on Home, the home command keeps tabs open, and clicking an item leaves Home.
