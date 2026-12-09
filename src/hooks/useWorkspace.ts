import { useCallback } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { api } from '../lib/tauri'
import { useWorkspaceStore } from '../store/workspace'
import { useNotesStore } from '../store/notes'
import { useSettingsStore } from '../store/settings'
import { useGitAutoPull } from './useGitAutoPull'
import { useGitAutoCommit } from './useGitAutoCommit'
import { clearNavigationHistory } from '../lib/navigationHistory'
import { layoutFromSession, sessionTabs } from '../lib/editorGroups'

export async function refreshTree(): Promise<void> {
  const path = useWorkspaceStore.getState().path
  if (!path) return
  const tree = await api.notes.scan(path, useSettingsStore.getState().settings.shownDotFolders)
  useNotesStore.getState().setNotes(tree.notes)
  useNotesStore.getState().setFolders(tree.folders)
  useNotesStore.getState().setCanvases(tree.canvases)
  await refreshCourses(path)
}

// The Null IDE host does not handle list_courses; a tree without course marks beats no tree.
async function refreshCourses(path: string): Promise<void> {
  try {
    useNotesStore.getState().setCourses(await api.course.list(path))
  } catch {
    useNotesStore.getState().setCourses([])
  }
}

export async function refreshTags(): Promise<void> {
  const path = useWorkspaceStore.getState().path
  if (!path) return
  const tags = await api.notes.listTags(path)
  useNotesStore.getState().setTags(tags)
}

export async function refreshRecents(): Promise<void> {
  useWorkspaceStore.getState().setRecentWorkspaces(await api.workspace.recents())
}

export function useWorkspace() {
  const { setPath, openTab, setExpandedFolders, resetForNewWorkspace } = useWorkspaceStore()
  const { setNotes, setFolders, setCanvases } = useNotesStore()
  const { checkForUpdates } = useGitAutoPull()
  const { flushGitCommit } = useGitAutoCommit()

  const saveSession = useCallback(async () => {
    const {
      path,
      layout,
      sidebarCollapsed,
      tagsCollapsed,
      canvasViewports,
      expandedFolders,
      recentSearches,
      git,
    } = useWorkspaceStore.getState()
    if (!path || useWorkspaceStore.getState().singleNote) return
    await api.workspace.save(path, {
      ...sessionTabs(layout),
      sidebarCollapsed,
      tagsCollapsed,
      canvasViewports,
      expandedFolders,
      recentSearches,
      git,
    })
  }, [])

  const closeWorkspace = useCallback(async () => {
    await saveSession()
    await flushGitCommit()
    resetForNewWorkspace()
    clearNavigationHistory()
    setNotes([])
    setFolders([])
    setCanvases([])
    setPath(null)
  }, [saveSession, flushGitCommit, resetForNewWorkspace, setNotes, setFolders, setCanvases, setPath])

  // Read the folder before touching any state: a recent workspace can be gone
  // by the time it's clicked, and a failed scan must leave the current one open.
  const openWorkspaceAt = useCallback(
    async (selected: string, opts: { remember?: boolean } = {}) => {
      const { remember = true } = opts
      const {
        setFolderError,
        setFolderLoading,
        setRecentWorkspaces,
        setRecentSearches,
        setGit,
        setRepoMode,
        setGitPriorAutomation,
        setSidebarCollapsed,
        setTagsCollapsed,
        restoreLayout,
      } = useWorkspaceStore.getState()
      setFolderLoading(true)
      let tree, session
      try {
        ;[tree, session] = await Promise.all([
          api.notes.scan(selected, useSettingsStore.getState().settings.shownDotFolders),
          api.workspace.load(selected),
        ])
      } catch (e) {
        setFolderError(e instanceof Error ? e.message : String(e))
        setFolderLoading(false)
        return
      }

      await saveSession()
      await flushGitCommit()
      resetForNewWorkspace()
      clearNavigationHistory()

      setPath(selected)
      await api.workspace.watch(selected)
      setNotes(tree.notes)
      setFolders(tree.folders)
      setCanvases(tree.canvases)
      setExpandedFolders(session.expandedFolders)
      setRecentSearches(session.recentSearches)
      setGit(session.git)
      setSidebarCollapsed(session.sidebarCollapsed ?? false)
      setTagsCollapsed(session.tagsCollapsed ?? false)
      const known = new Set([...tree.notes.map((n) => n.path), ...tree.canvases])
      restoreLayout(layoutFromSession(session, (p) => known.has(p)))
      useWorkspaceStore.getState().setCanvasViewports(session.canvasViewports ?? {})
      await refreshTags()
      await refreshCourses(selected)
      if (remember) {
        setRecentWorkspaces(await api.workspace.remember(selected))
      }
      setFolderLoading(false)

      // Best-effort and genuinely non-blocking: detached from the returned
      // promise so a slow/offline `git fetch` can't hold up callers (e.g.
      // Layout.tsx landing on a --select-file tab) behind network I/O that
      // has nothing to do with the workspace being ready to use.
      void (async () => {
        // Best-effort: a missing `git` binary or any other detection failure
        // just means no repo prompt, never a blocked workspace open.
        let mode = null
        try {
          mode = await api.git.detectRepo(selected)
          setRepoMode(mode)
          if (mode) await checkForUpdates(selected)
        } catch {
          setRepoMode(null)
        }

        // Only worth asking (#78) while the one-time prompt hasn't been
        // answered yet on this machine — same best-effort posture as
        // detection above, never blocks the open.
        let priorAutomation = false
        if (mode && !session.git.prompted) {
          try {
            priorAutomation = await api.git.detectPriorAutomation(selected)
          } catch {
            priorAutomation = false
          }
        }
        setGitPriorAutomation(priorAutomation)
      })()
    },
    [
      setPath,
      setNotes,
      setFolders,
      setCanvases,
      setExpandedFolders,
      resetForNewWorkspace,
      saveSession,
      flushGitCommit,
      checkForUpdates,
    ],
  )

  // The file's folder is the root so sidecars land beside it, but nothing
  // else of that folder is touched: no scan, watcher, session file or git.
  const openSingleNote = useCallback(
    async (dir: string, file: string) => {
      await saveSession()
      await flushGitCommit()
      resetForNewWorkspace()
      clearNavigationHistory()
      setPath(dir)
      useWorkspaceStore.getState().setSingleNote(true)
      setNotes([])
      setFolders([])
      setCanvases([])
      openTab(file)
    },
    [setPath, setNotes, setFolders, setCanvases, openTab, resetForNewWorkspace, saveSession, flushGitCommit],
  )

  const openWorkspace = useCallback(async () => {
    const selected = await open({ directory: true, multiple: false })
    if (!selected || Array.isArray(selected)) return
    await openWorkspaceAt(selected)
  }, [openWorkspaceAt])

  return { openWorkspace, openWorkspaceAt, openSingleNote, saveSession, closeWorkspace }
}
