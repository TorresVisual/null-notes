# Watcher and external changes

## Summary

If another program, Git or Syncthing changes a note you are not editing, the app quietly shows the new text. If you have unsaved edits and the file changes underneath you, the app asks which version to keep. Your own typing never triggers that question.

## Where

- [watcher.rs](../../../src-tauri/src/commands/watcher.rs): `watch_workspace`, path classification, batching.
- [noteBuffers.ts](../../../src/store/noteBuffers.ts): `onWorkspaceChanged`, `keepMine`, `reloadTheirs`.
- [useExternalChanges.ts](../../../src/hooks/useExternalChanges.ts): tree refresh and reindex-from-disk for notes nobody has open.

## How it works

`watch_workspace` runs a recursive `notify` watcher on the workspace. Events are batched until a debounce window passes without news, then split into three events: `bookmarks-changed`, `canvas-changed` (canvases and `.base` files) and `workspace-changed` (notes). Starting a new watcher drops the old one, so switching workspaces never leaves two.

Each open note's buffer listens for `workspace-changed`. It re-reads the file and compares:

1. Disk equals the buffer, or equals one of the last 4 contents we wrote: our own write echoing back. Clear any prompt and carry on.
2. Otherwise, if edits are pending: hold autosave, set `conflict`, keep the incoming text. The user picks `keepMine` (write ours) or `reloadTheirs` (take disk).
3. Otherwise the buffer is clean: replace its content silently.

## Invariants and gotchas

- The watcher reports our own writes. Compare disk to the buffer and to `recentWrites` before calling anything an external edit, or typing raises false conflicts.
- A dirty buffer is never overwritten from disk; it prompts.
- While a prompt is up, autosave is held, or it would clobber the other version.
- Temp files, `.ink`/`.pdf` sidecars and dot-directories are not note paths; read-only access events are ignored.
- Canvases stay off `workspace-changed`: that path reindexes from disk, and a canvas is JSON.
- Moving a note to [trash](trash.md) looks like an ordinary deletion to the watcher.

## Why

External edits are normal for a plain-files app (Git pulls, other editors). Silent overwrite loses either the user's typing or their collaborator's change, so the rule is: follow the disk when nothing is at stake, ask when something is.

## Tests

Path classification in the `#[cfg(test)]` block of [watcher.rs](../../../src-tauri/src/commands/watcher.rs); conflict flows in [noteBuffers.test.ts](../../../src/store/noteBuffers.test.ts). Run: `cargo test`, `npm test`.
