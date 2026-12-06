import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { api } from '../lib/tauri'
import { useWorkspaceStore } from '../store/workspace'
import { useBookmarksStore } from '../store/bookmarks'
import { useBaseRowsStore } from '../store/baseRows'
import { refreshTree, refreshTags } from './useWorkspace'

// The watcher sees every create, edit and delete under the workspace, whoever
// made it — the CLI, a file manager, a git pull. Queueing its paths means a
// delete (which no editor save ever announces) still reaches the auto-commit.
function queueForCommit(paths: string[]) {
  const { addGitPendingPath } = useWorkspaceStore.getState()
  for (const path of paths) addGitPendingPath(path)
}

// Files are the source of truth, so anything that edits them — another editor,
// a git pull, a sync client — has to be able to move the index and the tree.
export function useExternalChanges() {
  const workspace = useWorkspaceStore((s) => s.path)

  useEffect(() => {
    if (workspace) void useBookmarksStore.getState().load(workspace)
  }, [workspace])

  useEffect(() => {
    const unlisten = listen('bookmarks-changed', () => void useBookmarksStore.getState().reload())
    return () => void unlisten.then((off) => off())
  }, [])

  useEffect(() => {
    const unlisten = listen<string[]>('study-changed', (event) => queueForCommit(event.payload))
    return () => void unlisten.then((off) => off())
  }, [])

  useEffect(() => {
    const unlisten = listen<string[]>('canvas-changed', (event) => {
      queueForCommit(event.payload)
      void refreshTree()
      void useBaseRowsStore.getState().reload()
    })
    return () => void unlisten.then((off) => off())
  }, [])

  useEffect(() => {
    const unlisten = listen<string[]>('workspace-changed', async (event) => {
      const workspace = useWorkspaceStore.getState().path
      if (!workspace) return
      queueForCommit(event.payload)
      await Promise.all(
        event.payload.map((path) => api.notes.reindexFromDisk(path, workspace)),
      )
      await refreshTree()
      await refreshTags()
      await useBaseRowsStore.getState().reload()
    })
    return () => void unlisten.then((off) => off())
  }, [])
}
