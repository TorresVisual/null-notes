# Editor groups and split editing

## Summary

Split the editor into two groups, side by side or stacked, each with its own tabs, pinned tabs and Source/Preview mode. Split from a command, a tab's context menu, or by dropping a tab on any edge of the editor. The same note can be open in both groups and stays in sync.

## Where

- [EditorGroups.tsx](../../../src/components/EditorGroups.tsx), [EditorGroupPane.tsx](../../../src/components/EditorGroupPane.tsx), [EditorPane.tsx](../../../src/components/EditorPane.tsx), [TabBar.tsx](../../../src/components/TabBar.tsx).
- [editorGroups.ts](../../../src/lib/editorGroups.ts): pure layout operations.
- [noteBuffers.ts](../../../src/store/noteBuffers.ts): the shared per-path buffer.
- [workspace.ts](../../../src/store/workspace.ts): layout state, persisted in `.workspace.json`.

## How it works

The layout is at most two groups arranged as a row or a column. Each group has its own tab list, active tab and view mode; one group is focused (last click or focus) and keyboard commands act on it. The divider resets to 50/50 on double-click and resizes from the keyboard. Both groups get the same side panels (Outline, Outgoing Links, Backlinks, History). Layout (direction, ratio, tabs, modes, focus) persists per workspace.

Canvas and Bases tabs are not note-backed, keep their own state and cannot be moved into the second group.

## Invariants and gotchas

- One buffer per note path. `noteBuffers.ts` owns content, timers, `recentWrites` and the watcher listener, ref-counted; `useNote` only subscribes. A second view with its own copy means two writers racing on one file.
- Typing in one group must not raise a false conflict in the other: the own-write check covers both.
- `useInkStore.activeCanvasId` is a single global slot, so a note open in both groups makes interrupted ink edits somewhat likelier (known limitation).
- Menu commands reach editors as global window events (`command:insert-ink`, `command:split-tasks`). With two editors mounted each listener must act only on the focused one, or the command fires in both groups.
- Edge drops: with one group the outer 25% of each edge splits (nearest edge wins in corners); with two groups a drop always lands in the centre of a group (`dropZoneAt`).
- Layout is UI state: gitignored `.workspace.json`, never in a note.

## Why

Split editing began as a single `secondaryTab` pointer into the shared tab list (#54), driven by one case: an exercise sheet beside its worked solution. That left no per-side tabs, no focus tracking and no keyboard control, so #235 replaced it with groups, as in VS Code. Shared buffers were chosen over de-duplicating in `Layout` (rejected: a stale read when one group leaves a note while the other opens it) and over forbidding the same note twice (declined). More than two groups, grids and chord shortcuts were left out on purpose.

## Tests

[editorGroups.test.ts](../../../src/lib/editorGroups.test.ts), [EditorGroups.test.tsx](../../../src/components/EditorGroups.test.tsx), [TabBar.test.tsx](../../../src/components/TabBar.test.tsx), [noteBuffers.test.ts](../../../src/store/noteBuffers.test.ts). Run: `npm test`.

Absorbed: `split-pane-editing` and `editor-groups` specs and plans.
