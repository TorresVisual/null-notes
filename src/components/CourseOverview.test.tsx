import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CourseOverview } from './CourseOverview'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: { course: { list: vi.fn() } },
}))

const course = {
  path: '/ws/Logic',
  name: 'Logic',
  language: 'de',
  codeLanguage: 'pseudocode',
  lectures: [
    { path: '/ws/Logic/Basics.md', title: 'Basics', number: 1 },
    { path: '/ws/Logic/Equivalence.md', title: 'Equivalence', number: 3 },
  ],
}

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('CourseOverview', () => {
  it('hints how to start when the workspace has no course', async () => {
    vi.mocked(api.course.list).mockResolvedValue([])
    render(<CourseOverview onClose={vi.fn()} />)
    expect(await screen.findByText(/No courses yet/)).toBeInTheDocument()
  })

  it('lists lectures in order with placeholder draft and outdated counts', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    render(<CourseOverview onClose={vi.fn()} />)

    await screen.findByText('Logic')
    const rows = screen.getAllByRole('button', { name: /^\d+ ·/ })
    expect(rows.map((r) => r.textContent)).toEqual(['1 · Basics', '3 · Equivalence'])
    expect(screen.getByText('Pending drafts: 0')).toBeInTheDocument()
    expect(screen.getByText('Outdated: 0')).toBeInTheDocument()
  })

  it('opens a lecture as a tab and closes', async () => {
    const openTab = vi.fn()
    useWorkspaceStore.setState({ openTab })
    vi.mocked(api.course.list).mockResolvedValue([course])
    const onClose = vi.fn()
    render(<CourseOverview onClose={onClose} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: '3 · Equivalence' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(openTab).toHaveBeenCalledWith('/ws/Logic/Equivalence.md')
  })
})
