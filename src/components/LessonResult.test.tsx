import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonResult } from './LessonResult'
import { api } from '../lib/tauri'
import { useWorkspaceStore } from '../store/workspace'

vi.mock('../lib/tauri', () => ({
  api: { course: { readLessonResult: vi.fn(), recordLesson: vi.fn() } },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const lecture = { path: '/ws/Logic/Basics.md', title: 'Basics' }

describe('LessonResult', () => {
  it('records only what the student confirms, as corrected', async () => {
    useWorkspaceStore.setState({ path: '/ws' })
    vi.mocked(api.course.readLessonResult).mockResolvedValue({
      entries: [{ concept: 'Atoms', status: 'known', wrong: '' }],
      rejected: ['Great work!'],
    })
    vi.mocked(api.course.recordLesson).mockResolvedValue()
    const onRecorded = vi.fn()
    const user = userEvent.setup()
    render(<LessonResult lecture={lecture} onClose={vi.fn()} onRecorded={onRecorded} />)

    await user.type(screen.getByRole('textbox', { name: 'Lesson result' }), 'Atoms | known |')
    await user.click(screen.getByRole('button', { name: 'Read' }))
    expect(await screen.findByText('Great work!')).toBeTruthy()
    expect(api.course.recordLesson).not.toHaveBeenCalled()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Atoms' }), 'shaky')
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await waitFor(() =>
      expect(api.course.recordLesson).toHaveBeenCalledWith('/ws', lecture.path, [
        { concept: 'Atoms', status: 'shaky', wrong: '' },
      ]),
    )
    expect(onRecorded).toHaveBeenCalled()
  })
})
