# Workspaces and recents

## Summary

The start screen and the File menu list the workspaces you opened lately. Close Workspace returns to the start screen without quitting. On Windows the taskbar icon's right-click menu lists them too.

## Where

- [workspace.rs](../../../src-tauri/src/commands/workspace.rs): `recent_workspaces`, `remember_workspace`, `delete_workspace`, `load_workspace`, `save_workspace`, startup arguments.
- [jumplist.rs](../../../src-tauri/src/commands/jumplist.rs): the Windows taskbar jump list.
- [useWorkspace.ts](../../../src/hooks/useWorkspace.ts): `openWorkspaceAt`, `closeWorkspace`.
- [Titlebar.tsx](../../../src/components/Titlebar.tsx): the File menu entries (`open-recent:<path>`).

## How it works

`recent-workspaces.json` in the app-data dir holds a most-recent-first list, capped at 8. Opening a workspace moves it to the front. A path that no longer exists is hidden but kept, so a workspace on an unplugged drive returns by itself. `.workspace.json` inside the workspace holds that folder's UI state (tabs, expanded folders, editor-group layout, canvas viewports) and is gitignored.

`closeWorkspace` saves the session, resets the stores and sets the path to `null`; the layout then shows the picker. No watcher teardown is needed: the listener ignores events while the path is null.

## Invariants and gotchas

- Recents are machine-local; `.workspace.json` is in the workspace but must stay out of Git ([storage boundary](storage-boundary.md)).
- `saveSession` runs before anything is cleared, the same order as switching workspaces.
- The jump list is native Windows Shell code, rebuilt from the recents list whenever it changes.
- A single-file open (a `.md` passed on the command line) uses a temporary workspace for that file's folder.

## Why

The picker already showed recents, but there was no way back to it, and reaching a recent workspace meant going through the picker. The File menu entries reuse the same list rather than a second one. The taskbar entry was requested as OS integration, not an in-app menu.

## Tests

Recents and argument parsing have Rust tests in [workspace.rs](../../../src-tauri/src/commands/workspace.rs); store behaviour in [workspace.test.ts](../../../src/store/workspace.test.ts). Run: `cargo test`, `npm test`.
