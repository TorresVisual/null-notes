# Trash

## Summary

Deleting a note or folder moves it, with its drawings, PDFs and images, into a trash instead of destroying it. A toast offers Undo. Later, a Trash dialog (command palette) lists what was deleted and restores it to where it was, or deletes it for good.

## Where

- [trash.rs](../../../src-tauri/src/commands/trash.rs): `trash_files`, `restore_files`, `delete_note`, `delete_folder`, `list_trash`, `restore_trash_entry`, `purge_trash_entry`, `empty_trash`.
- [TrashDialog.tsx](../../../src/components/TrashDialog.tsx): the dialog, reusing the `.settings-panel` classes.

## How it works

Each trash entry is a directory `<app-data>/trash/<entry-id>/` holding `payload/` (the moved files under their own names) and `manifest.json` (original path, workspace, folder or note, display name, time). A note moves with its `ink`, `pdf`, `diagrams` and `assets` sidecars; a folder moves whole. The move is a rename, or copy then remove when the workspace is on another volume. The manifest is written last, and the index rows are dropped afterwards through `forget_note` / `remove_notes_under`.

Restore moves the payload back, recreating missing parent folders, reindexes the notes and returns the final path. If the original path is taken it restores as `Title (restored).md`, then `(restored 2)`, with sidecars renamed to match.

Single notes have no confirm dialog; folders keep one.

## Invariants and gotchas

- Trash is in the app-data dir, never in the workspace ([storage boundary](storage-boundary.md)). It is not synced and not rebuildable; losing it loses only the safety net.
- Restore never overwrites. Collision names are generated, not asked.
- The source is removed only after the destination is complete; no half-state.
- Entry ids come from the frontend and become paths: `entry_dir` accepts exactly one normal path component.
- `.canvas` and `.base` files stand alone: they take none of a same-named note's sidecars.
- No automatic purge. Large ink sidecars accumulate until the user empties the trash.
- To the [watcher](watcher-and-conflicts.md) a trashed note is an ordinary deletion; Git records it as one, and Undo queues the paths again.

## Why

A misclick on a note holding a long hand-drawn proof lost it for good, and Git only helps if the content was already committed. Chosen: app-data trash with in-app restore. Rejected: a workspace `.trash/` (every `.gitignore` needs migrating and Syncthing syncs dead ink) and the OS recycle bin (a new dependency, and no restore from inside the app). Recovery on another machine was judged out of scope.

## Tests

Rust tests in [trash.rs](../../../src-tauri/src/commands/trash.rs): note with all sidecars, folder, collision, missing parent, canvas and base, id validation. [TrashDialog.test.tsx](../../../src/components/TrashDialog.test.tsx). Run: `cargo test`, `npm test`.
