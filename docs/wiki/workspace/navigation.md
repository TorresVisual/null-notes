# Folder tree and workspace switching

## Summary

The sidebar shows the workspace as a tree of folders and notes. You can create, rename and delete folders, and drag a note onto a folder to move it. Empty folders stay visible. Search is only the `Ctrl+K` search, and switching to another workspace gives you that workspace's own tabs and expanded folders.

## Where

- [Sidebar.tsx](../../../src/components/Sidebar.tsx), [FolderTree.tsx](../../../src/components/FolderTree.tsx), [TreeNode.tsx](../../../src/components/TreeNode.tsx).
- [folderTree.ts](../../../src/lib/folderTree.ts): flat paths into a nested tree, no React.
- [workspace.ts](../../../src/store/workspace.ts): `resetForNewWorkspace`, expanded folders, selected folder.
- [useWorkspace.ts](../../../src/hooks/useWorkspace.ts): `openWorkspace`, `saveSession`.
- Backend: `scan_workspace`, `create_folder`, `rename_folder`, `delete_folder`, `move_note` in [notes.rs](../../../src-tauri/src/commands/notes.rs).

## How it works

`scan_workspace` walks the workspace recursively and returns notes plus folder paths, so empty folders appear. Sidecar directories (`.ink`, and the later `.pdf`, `.assets`, `.diagrams`) and dot-directories are not folders. Folder structure is derived from the filesystem, with no tables of its own. Renaming or deleting a folder updates the index by path prefix. Open tabs under a renamed folder are rewritten, and tabs under a deleted one are closed. Expanded folders persist in `.workspace.json`, all expanded on first open.

Opening another workspace saves the outgoing session first, then resets per-workspace UI state, then loads the new one.

## Invariants and gotchas

- Prefix updates and tab rewrites match on `path + separator`, so `Course1` never touches `Course10`.
- `save_note` takes the workspace root from the frontend. Deriving it from the parent directory put subfolder notes under the wrong workspace and made them vanish from lists.
- A move or rename carries the note's sidecars with it.
- Name collisions come back as errors shown inline, never swallowed.
- Only notes drag in the tree. Folders are created, renamed and deleted, not dragged.
- Switching workspaces must save then reset in that order. Resetting first loses the outgoing session, and not resetting leaves the old tabs in the new tab bar.

## Why

A flat list stopped scaling past a handful of notes. Folders are filesystem state with no shared machinery with tags, so they shipped first and alone. The inline "Filter by title" box was removed because `Ctrl+K` already does everything it did plus content search, and two inconsistent search boxes confused. Note rename through a context menu stayed out, because the title comes from the heading by design.

Sources: [folder-navigation-design.md](../../specs/folder-navigation-design.md), [navigation-organization-design.md](../../specs/navigation-organization-design.md), [folder-navigation.md](../../plans/folder-navigation.md), [navigation-organization.md](../../plans/navigation-organization.md).

## Tests

- `npx vitest run src/lib/folderTree.test.ts src/components/FolderTree.test.tsx src/components/TreeNode.test.tsx src/store/workspace.test.ts`.
- `cargo test` in `src-tauri/` covers the recursive scan and prefix updates.
- [folder-dnd.e2e.ts](../../../e2e/specs/folder-dnd.e2e.ts) covers drag and drop.
- `openWorkspace` has no unit test, because it wraps the native folder picker.
