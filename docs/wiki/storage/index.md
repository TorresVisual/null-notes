# Storage and save path

Covers saving notes, the watcher, note buffers, sidecars, the SQLite index, note properties.

- [The save path](save-path.md): atomic writes, the save and reindex debounces.
- [Note buffers](note-buffers.md): one shared buffer per note path.
- [Watcher and external changes](watcher-and-conflicts.md): own-write echoes, conflict prompts.
- [The storage boundary and sidecars](storage-boundary.md): what syncs and what stays on this machine.
- [Note properties](note-properties.md): frontmatter as the source of truth, surgical edits.
- [Search index](search-index.md): `index.db`, FTS, rescans.
- [Tags, backlinks and outgoing links](tags-and-links.md): extraction and the two panels.
- [Trash](trash.md): recoverable delete and restore.
- [Note history](note-history.md): Git history panel and local version snapshots.
- [Workspaces and recents](workspace-recents.md): recent list, close workspace, `.workspace.json`.
- [Error log](error-log.md): panics, crashes and `console.error` kept locally.
