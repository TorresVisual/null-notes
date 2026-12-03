# Agent canvas

## Summary

A `.canvas` file is a pannable board of cards. An AI agent running in your IDE fills it in one labelled "pass" at a time, so you can check each pass by eye: the question it asked, what it added, what it linked to. You can also move, resize, add and delete cards yourself. The app contains no AI code. It only shows what the agent wrote to the file. Desktop only.

## Where

- [CanvasPane.tsx](../../../src/components/CanvasPane.tsx), [src/components/canvas/CanvasView.tsx](../../../src/components/canvas/CanvasView.tsx): the React Flow view, toolbar and pass legend.
- [jsonCanvas.ts](../../../src/lib/jsonCanvas.ts), [canvasFlow.ts](../../../src/lib/canvasFlow.ts), [canvasMerge.ts](../../../src/lib/canvasMerge.ts), [canvasPath.ts](../../../src/lib/canvasPath.ts): parse, mapping, merge and path checks.
- [useCanvas.ts](../../../src/hooks/useCanvas.ts), [useCanvasViewport.ts](../../../src/hooks/useCanvasViewport.ts).
- The agent side: the `brainstorm-canvas` skill in [agent-skills.md](agent-skills.md).

## How it works

The file is valid JSON Canvas plus extension fields: a top-level `lastPass`, and `pass`, `author` and `edited` on cards and edges. Each pass is one group labelled `Pass <n> · <topic>` that starts with a question card. The write protocol an agent follows is: re-read the file, take `lastPass + 1`, append the group and its cards, never touch existing elements, write the whole file atomically, then report the pass number in chat.

The app reads and writes the file through the generic note commands, with no canvas-specific commands. An external write goes through the watcher. Appended elements with new ids merge into an open buffer silently, and a prompt appears only when the same element changed on both sides. A new pass pans into view, pulses once and shows a toast.

## Invariants and gotchas

- File-card paths are untrusted input. They are checked like any process-launch path: no shell, every component `Normal`, the target must exist, and nothing outside the workspace opens. Backslash traversal is rejected too.
- A canvas that fails to parse is read-only with an error banner and is never overwritten.
- Pass colours come from a fixed palette of 8 design tokens, assigned by the app. An agent's own `color` is kept on save but not shown, so an agent cannot mislead through colour.
- `pass` is permanent identity. Editing an agent card sets `edited: true`. Moving or resizing is not an edit.
- A canvas path must never reach `useNote` or the editor, or the JSON would be saved as Markdown.
- The viewport lives in `.workspace.json`, never in the `.canvas`. Node array order is z-order and is never reordered.
- `link` cards show their URL as inert text and are never fetched.
- Canvases stay out of search, backlinks and the graph. Deleting one goes through the recoverable trash.

## Why

The point is to see what an agent is thinking, so each pass is a visibly separate, checkable unit. A freeform canvas had been closed as "won't build" because x/y objects have no Markdown form. This reopened it narrowly: a separate file, never embedded in a note, so no `.md` changes. React Flow was chosen over a hand-built view (the same format with far more pan, zoom and edge code) and over Excalidraw (not agent-writable and no pass concept). There is no per-pass "reviewed" flag, auto-layout or live streaming; a pass appears whole.

Sources: [agent-canvas-design.md](../../specs/agent-canvas-design.md), [agent-canvas.md](../../plans/agent-canvas.md).

## Tests

- `npx vitest run src/lib/jsonCanvas.test.ts src/lib/canvasMerge.test.ts src/lib/canvasPath.test.ts src/hooks/useCanvas.test.ts src/components/canvas/PassLegend.test.tsx`.
- [agent-canvas.e2e.ts](../../../e2e/specs/agent-canvas.e2e.ts) drives the real view.
