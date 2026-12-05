import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TreeNode } from './TreeNode'
import { useWorkspaceStore } from '../store/workspace'
import { useNotesStore } from '../store/notes'
import { api } from '../lib/tauri'
import { promptText } from '../store/promptDialog'
import type { FolderTreeNode, NoteTreeNode } from '../lib/folderTree'

vi.mock('../lib/tauri', () => ({
  api: {
    notes: { scan: vi.fn() },
    course: { createLecture: vi.fn(), list: vi.fn() },
  },
}))

vi.mock('../store/promptDialog', () => ({ promptText: vi.fn() }))

const lectureNote: NoteTreeNode = {
  type: 'note',
  name: 'Propositional Logic',
  path: '/ws/Logic 101/Propositional Logic.md',
  note: {
    id: '1',
    title: 'Propositional Logic',
    path: '/ws/Logic 101/Propositional Logic.md',
    workspace: '/ws',
    updatedAt: 0,
  },
}

const courseFolder: FolderTreeNode = {
  type: 'folder',
  name: 'Logic 101',
  path: '/ws/Logic 101',
  children: [lectureNote],
}

const plainFolder: FolderTreeNode = { type: 'folder', name: 'Misc', path: '/ws/Misc', children: [] }

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws', openTabs: [], activeTab: null, expandedFolders: [courseFolder.path] })
  useNotesStore.setState({
    notes: [lectureNote.note],
    folders: [],
    tags: [],
    courses: [
      {
        path: courseFolder.path,
        name: 'Logic 101',
        language: 'en',
        codeLanguage: 'pseudocode',
        ai: false,
        lectures: [{ path: lectureNote.path, title: 'Propositional Logic', number: 3, materials: [] }],
      },
    ],
  })
  vi.mocked(api.notes.scan).mockResolvedValue({ notes: [], folders: [], canvases: [] })
  vi.mocked(api.course.list).mockResolvedValue([])
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('TreeNode courses', () => {
  it('marks a course folder and not a plain one', () => {
    render(
      <ul>
        <TreeNode entry={courseFolder} />
        <TreeNode entry={plainFolder} />
      </ul>,
    )
    expect(screen.getByText('Logic 101').closest('.tree-row')).toHaveClass('tree-course')
    expect(screen.getByText('Misc').closest('.tree-row')).not.toHaveClass('tree-course')
  })

  it('shows a lecture as its number and title, and opens it on click', async () => {
    render(<TreeNode entry={courseFolder} />)
    await userEvent.click(screen.getByText('3 · Propositional Logic'))
    expect(useWorkspaceStore.getState().activeTab).toBe(lectureNote.path)
  })

  it('offers New lecture on a course folder only', async () => {
    const { unmount } = render(<TreeNode entry={courseFolder} />)
    fireEvent.contextMenu(screen.getByText('Logic 101'))
    expect(await screen.findByText('New lecture')).toBeInTheDocument()
    unmount()

    render(<TreeNode entry={plainFolder} />)
    fireEvent.contextMenu(screen.getByText('Misc'))
    await screen.findByText('New canvas')
    expect(screen.queryByText('New lecture')).not.toBeInTheDocument()
  })

  it('New lecture creates the lecture in the course and opens it', async () => {
    vi.mocked(promptText).mockResolvedValue('Equivalence Checking')
    vi.mocked(api.course.createLecture).mockResolvedValue({
      ...lectureNote.note,
      title: 'Equivalence Checking',
      path: '/ws/Logic 101/Equivalence Checking.md',
    })
    render(<TreeNode entry={courseFolder} />)
    fireEvent.contextMenu(screen.getByText('Logic 101'))
    await userEvent.click(await screen.findByText('New lecture'))

    await waitFor(() =>
      expect(api.course.createLecture).toHaveBeenCalledWith('/ws', courseFolder.path, 'Equivalence Checking'),
    )
    await waitFor(() =>
      expect(useWorkspaceStore.getState().activeTab).toBe('/ws/Logic 101/Equivalence Checking.md'),
    )
  })
})
