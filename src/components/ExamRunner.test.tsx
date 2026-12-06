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
      bossSitting: vi.fn(),
      critiqueAnswer: vi.fn(),
      gradeExamAnswer: vi.fn(),
      courseQueue: vi.fn(),
      courseMastery: vi.fn(),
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

  it('gives each question a result and an explanation, and an AI critique moves nothing', async () => {
    vi.mocked(api.course.critiqueAnswer).mockResolvedValue({ feedback: 'Mention the diagonal.', advice: 0.2, followUp: null })
    const user = userEvent.setup()
    render(<ExamRunner coursePath="/ws/L" lectures={[]} onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Start mid' }))
    await user.type(await screen.findByLabelText('Answer 1'), 'It loops.')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    const q1 = screen.getByLabelText('Question 1')
    expect(within(q1).getByRole('status', { name: 'Result 1' }).textContent).toBe('Not graded yet')
    await user.click(within(q1).getByRole('button', { name: 'Check with AI' }))
    expect((await screen.findByLabelText('Critique 1')).textContent).toBe('Mention the diagonal.')
    expect(within(q1).getByText('AI advice, not graded')).toBeTruthy()
    expect(api.course.gradeExamAnswer).not.toHaveBeenCalled()
    expect(within(q1).getByRole('status', { name: 'Result 1' }).textContent).toBe('Not graded yet')
    expect(screen.getByText('Graded 0 of 2 · 0 of 10 points')).toBeTruthy()

    await user.click(within(q1).getByRole('button', { name: 'Partly' }))
    expect(await within(q1).findByText('Partly · 2.5 of 5 points')).toBeTruthy()
    expect(screen.getByLabelText('Solution 1').textContent).toBe('Diagonal.')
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

  it('reports weak concepts with their place in the recommendation queue, and recurring mistakes from this exam', async () => {
    vi.mocked(api.course.courseQueue).mockResolvedValue([
      { name: 'Sorting', score: 9, reasons: ['Unfamiliar'] },
      { name: 'Halting', score: 4, reasons: ['the latest attempt failed'] },
    ])
    vi.mocked(api.course.courseMastery).mockResolvedValue([
      { name: 'Halting', state: 'Learning', points: 0, successDays: 0, reasons: [], evidence: [], repeated: [{ item: 'Study/a.md#q1', kind: 'exam', misses: 2, last: '' }, { item: 'Study/z.md#q9', kind: 'exam', misses: 3, last: '' }], requires: [] },
    ])
    const user = userEvent.setup()
    render(<ExamRunner coursePath="/ws/L" lectures={[]} onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Start mid' }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull()
    await user.click(within(screen.getByLabelText('Question 1')).getByRole('button', { name: 'Missed it' }))
    await user.click(within(screen.getByLabelText('Question 2')).getByRole('button', { name: 'Got it' }))
    await user.click(screen.getByRole('button', { name: 'Report' }))

    const report = await screen.findByLabelText('Report')
    expect(within(report).getByText(/Halting · #2 in the recommendation queue: the latest attempt failed/)).toBeTruthy()
    expect(within(report).queryByText(/Sorting/)).toBeNull()
    expect(within(report).getByText('Study/a.md#q1 · missed 2 times')).toBeTruthy()
    expect(within(report).queryByText(/z\.md/)).toBeNull()
  })

  it('starts a boss fight straight into the sitting, and its grades are logged like any exam', async () => {
    const user = userEvent.setup()
    vi.mocked(api.course.bossSitting).mockResolvedValue(sitting)
    render(<ExamRunner coursePath="/ws/L" lectures={[]} boss="Lecture 01" onClose={vi.fn()} />)
    await user.type(await screen.findByLabelText('Answer 1'), 'It loops.')
    expect(api.course.bossSitting).toHaveBeenCalledWith('/ws', '/ws/L', 'Lecture 01')
    expect(screen.getByRole('heading', { name: /Boss fight/ })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await user.click(within(screen.getByLabelText('Question 1')).getByRole('button', { name: 'Got it' }))
    expect(api.course.gradeExamAnswer).toHaveBeenCalledWith('/ws', '/ws/L', 'a.md', 'q1', 'It loops.', 1)
  })
})
