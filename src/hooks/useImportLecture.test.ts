import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useImportLecture } from './useImportLecture'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'
import { showToast } from '../store/toast'
import { useNotesStore } from '../store/notes'

vi.mock('../lib/tauri', () => ({
  api: {
    pdf: { hasTextLayer: vi.fn(), importMarkdown: vi.fn(), storeSource: vi.fn() },
    properties: { edit: vi.fn() },
    course: { createLecture: vi.fn() },
    notes: { open: vi.fn(), save: vi.fn(), reindex: vi.fn() },
    assets: { write: vi.fn() },
  },
}))
vi.mock('../pdf/usePdfImport', () => ({
  usePdfImport: () => ({
    pickPdf: vi.fn().mockResolvedValue([{ path: '/tmp/Slides 3.pdf', title: 'Slides 3' }]),
    importPages: vi.fn(),
  }),
}))
vi.mock('../store/toast', () => ({ showToast: vi.fn() }))
vi.mock('./useWorkspace', () => ({ refreshTree: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  useWorkspaceStore.setState({ path: '/ws' })
  vi.mocked(api.pdf.hasTextLayer).mockResolvedValue(true)
  vi.mocked(api.pdf.importMarkdown).mockResolvedValue({ markdown: 'Body', images: [], flaggedSlides: [] })
  vi.mocked(api.course.createLecture).mockResolvedValue({
    id: '1', path: '/ws/C/Slides 3.md', title: 'Slides 3', workspace: '/ws', updatedAt: 0,
  })
  vi.mocked(api.notes.open).mockResolvedValue('---\nlecture: 3\n---\n# Slides 3\n')
})

describe('useImportLecture', () => {
  it('fills the lecture note, keeps its frontmatter and stores the source PDF', async () => {
    const { result } = renderHook(() => useImportLecture())
    await result.current('/ws/C')
    expect(api.notes.save).toHaveBeenCalledWith(
      '/ws', '/ws/C/Slides 3.md', '---\nlecture: 3\n---\n# Slides 3\n\nBody\n',
    )
    expect(api.pdf.importMarkdown).toHaveBeenCalledWith('/tmp/Slides 3.pdf', true, expect.objectContaining({ path: expect.any(String) }))
    expect(api.pdf.storeSource).toHaveBeenCalledWith('/ws', '/ws/C/Slides 3.md', '/tmp/Slides 3.pdf')
  })

  it('tags bare code fences with the course code language', async () => {
    useNotesStore.setState({
      courses: [{ path: '/ws/C', name: 'C', language: 'en', codeLanguage: 'python', ai: false, lectures: [] }],
    })
    vi.mocked(api.pdf.importMarkdown).mockResolvedValue({ markdown: '```\nx = 1\n```', images: [], flaggedSlides: [] })
    const { result } = renderHook(() => useImportLecture())
    await result.current('/ws/C')
    expect(api.notes.save).toHaveBeenCalledWith(
      '/ws', '/ws/C/Slides 3.md', expect.stringContaining('```python\nx = 1\n```'),
    )
  })

  it('lists slides without usable text by anchor in the frontmatter, adding no text for them', async () => {
    vi.mocked(api.pdf.importMarkdown).mockResolvedValue({
      markdown: 'Body', images: [], flaggedSlides: [2, 5],
    })
    vi.mocked(api.properties.edit).mockResolvedValue('EDITED')
    const { result } = renderHook(() => useImportLecture())
    await result.current('/ws/C')
    expect(api.properties.edit).toHaveBeenCalledWith(
      '---\nlecture: 3\n---\n# Slides 3\n\nBody\n',
      { type: 'set', key: 'flagged_slides', value: ['s2', 's5'] },
    )
    expect(api.notes.save).toHaveBeenCalledWith('/ws', '/ws/C/Slides 3.md', 'EDITED')
  })

  it('leaves the frontmatter alone when every slide has text', async () => {
    const { result } = renderHook(() => useImportLecture())
    await result.current('/ws/C')
    expect(api.properties.edit).not.toHaveBeenCalled()
  })

  it('tells the user when the import fails', async () => {
    vi.mocked(api.pdf.importMarkdown).mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() => useImportLecture())
    await result.current('/ws/C')
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('boom'))
    expect(api.notes.save).not.toHaveBeenCalled()
  })
})
