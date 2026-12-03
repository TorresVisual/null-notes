# Note buffers

## Summary

Open the same note in two editor groups and both show the same text, typed in either. The note is saved once, not twice.

## Where

- [noteBuffers.ts](../../../src/store/noteBuffers.ts): the store, `acquireNote`, `releaseNote`, `saveNote`, `flushNote`, `flushAllNotes`.
- [useNote.ts](../../../src/hooks/useNote.ts): the hook a view uses; it subscribes and does not own anything.
- [dirtyPaths.ts](../../../src/store/dirtyPaths.ts): which notes have unsaved edits (tab dots).

## How it works

One buffer per note path. A view calls `acquireNote(path)`; the first acquirer creates the internals (content, save and index timers, `recentWrites`, the `workspace-changed` listener) and loads the file, later acquirers only bump a reference count. `releaseNote` decrements; at zero it removes the buffer, flushes pending writes, and then runs asset garbage collection against the final content.

The public part, `useNoteBuffers`, holds what views render: `content`, `saveState` (`clean`, `dirty`, `saving`, `error`), `saveError`, `conflict`, `isLoading`. The timers and pending jobs stay in a private map so they never trigger renders.

A load that fails leaves the buffer unloaded; `saveNote` then drops edits until a real open succeeds.

## Invariants and gotchas

- One buffer per path. Never give a second view its own copy: two writers race on one file ([editor groups](../editor/editor-groups.md)).
- Save and reindex timers, `recentWrites` and the watcher listener live here and nowhere else.
- A failed open must not leave the previous note's text in the buffer, or the next edit saves over the wrong file.
- Orphaned images are deleted on close, not on each keystroke: reaping earlier would race ProseMirror's undo stack and turn Ctrl+Z into a broken image.
- A reopen of a note waits for the previous close to finish (`closing` map), so the flush lands before the reload.

## Why

Per-view state gave each editor group its own timers and its own idea of what was on disk, which produced false conflicts between a note and itself. A ref-counted shared buffer makes "who saves" a question with one answer. Rejected: a global lock around saves, which hides the duplicate state instead of removing it.

## Tests

[noteBuffers.test.ts](../../../src/store/noteBuffers.test.ts), [dirtyPaths.test.ts](../../../src/store/dirtyPaths.test.ts). Run: `npm test`.
