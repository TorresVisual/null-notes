import { useCallback } from 'react'
import { api } from '../lib/tauri'
import { promptText } from '../store/promptDialog'
import { useWorkspaceStore } from '../store/workspace'
import { refreshTree } from './useWorkspace'

export function useCreateLecture() {
  return useCallback(async (course: string): Promise<void> => {
    const { path: workspace, setFolderError, expandFolder, openTab, addGitPendingPath } =
      useWorkspaceStore.getState()
    if (!workspace) return
    const title = await promptText('Lecture title:')
    if (!title) return
    try {
      const note = await api.course.createLecture(workspace, course, title)
      setFolderError(null)
      expandFolder(course)
      addGitPendingPath(note.path)
      await refreshTree()
      openTab(note.path)
    } catch (e) {
      setFolderError(e instanceof Error ? e.message : String(e))
    }
  }, [])
}
