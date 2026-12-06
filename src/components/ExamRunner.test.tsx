import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExamRunner } from './ExamRunner'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: {
    course: {
      listExamSpecs: vi.fn(),
      saveExamSpec: vi.fn(),
      examSitting: vi.fn(),
      critiqueAnswer: vi.fn(),
      gradeExamAnswer: vi.fn(),
    },
  },
}))

const sitting = {
  minutes: 1,
  points: 10,
  questions: [
    { item: 'a.md', id: 'q1', concepts: ['Halting'], prompt: 'Why is halting undecidable?', hints: [], solution: 'Diagonal.' },
    { item: 'b.md', id: 'q1', concepts: ['Sorting'], prompt: 'Lower bound?', hints: [], solution: 'n log n.' },
  ],
}

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws' })
  vi.mocked(api.course.listExamSpecs).mockResolvedValue(['mid'])
  vi.mocked(api.course.examSitting).mockResolvedValue(sitting)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('ExamRunner', () => {
  it('hides solutions while sitting, then reviews and logs the own grade as exam evidence on submit', async () => {
    const user = userEvent.setup()
    render(<ExamRunner coursePath="/ws/L" lectures={['Lecture 01']} onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Start mid' }))
    expect(api.course.examSitting).toHaveBeenCalledWith('/ws', '/ws/L', 'mid')
    await user.type(await screen.findByLabelText('Answer 1'), 'It loops.')
    expect(screen.queryByLabelText('Solution 1')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.getByLabelText('Solution 1').textContent).toBe('Diagonal.')
    await user.click(within(screen.getByLabelText('Question 1')).getByRole('button', { name: 'Got it' }))
    expect(api.course.gradeExamAnswer).toHaveBeenCalledWith('/ws', '/ws/L', 'a.md', 'q1', 'It loops.', 1)
    expect(await screen.findByText('Graded 1 of 2 · 5 of 10 points')).toBeTruthy()
  })

  it('submits by itself when the time is up', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<ExamRunner coursePath="/ws/L" lectures={[]} onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Start mid' }))
    await screen.findByLabelText('Answer 1')
    expect(screen.queryByLabelText('Solution 1')).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000)
    })
    expect(screen.getByLabelText('Solution 1')).toBeTruthy()
  })
})
