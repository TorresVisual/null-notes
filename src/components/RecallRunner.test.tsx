import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RecallRunner } from './RecallRunner'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: { course: { practiceQuestions: vi.fn(), critiqueAnswer: vi.fn(), gradeAnswer: vi.fn() } },
}))

const question = {
  item: 'a.md',
  id: 'q1',
  concepts: ['Halting'],
  prompt: 'Why is halting undecidable?',
  hints: [],
  solution: 'Diagonal.\n\nSources: [[Lecture 03#s12]]',
}

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws' })
  vi.mocked(api.course.practiceQuestions).mockResolvedValue([question])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('RecallRunner', () => {
  it('critiques, offers the follow-up, reveals the sourced solution and logs the grade', async () => {
    vi.mocked(api.course.critiqueAnswer).mockResolvedValue({
      feedback: 'Mention the diagonal.\n\nSources: [[Lecture 03#s12]]',
      advice: 0.3,
      followUp: 'What breaks if H(H) halts?',
    })
    const user = userEvent.setup()
    render(<RecallRunner coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByText('Why is halting undecidable?')
    await user.type(screen.getByLabelText('Your answer'), 'It loops.')
    await user.click(screen.getByRole('button', { name: 'Check with AI' }))
    expect(api.course.critiqueAnswer).toHaveBeenCalledWith('/ws', '/ws/L', 'a.md', 'q1', 'It loops.')
    expect(await screen.findByText(/Follow-up: What breaks if H\(H\) halts\?/)).toBeTruthy()
    expect(screen.getByLabelText('Critique').textContent).toContain('[[Lecture 03#s12]]')
    await user.click(screen.getByRole('button', { name: 'Reveal answer' }))
    expect(screen.getByLabelText('Solution').textContent).toContain('Sources: [[Lecture 03#s12]]')
    await user.click(screen.getByRole('button', { name: 'Partly' }))
    expect(api.course.gradeAnswer).toHaveBeenCalledWith('/ws', '/ws/L', 'a.md', 'q1', 'It loops.', 0.5, 0)
    expect(await screen.findByText('All 1 questions done.')).toBeTruthy()
  })

  it('offers no follow-up for a complete answer', async () => {
    vi.mocked(api.course.critiqueAnswer).mockResolvedValue({ feedback: 'Good.', advice: 1, followUp: 'Extra?' })
    const user = userEvent.setup()
    render(<RecallRunner coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByText('Why is halting undecidable?')
    await user.type(screen.getByLabelText('Your answer'), 'Diagonal.')
    await user.click(screen.getByRole('button', { name: 'Check with AI' }))
    await screen.findByLabelText('Critique')
    expect(screen.queryByText(/Follow-up/)).toBeNull()
  })

  it('opens hints one at a time and logs how many were used with the grade', async () => {
    vi.mocked(api.course.practiceQuestions).mockResolvedValue([{ ...question, hints: ['Think diagonal.', 'Assume H exists.'] }])
    const user = userEvent.setup()
    render(<RecallRunner coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByText('Why is halting undecidable?')
    expect(screen.queryByText('Think diagonal.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show hint (1 of 2)' }))
    expect(screen.getByText('Think diagonal.')).toBeTruthy()
    expect(screen.queryByText('Assume H exists.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show hint (2 of 2)' }))
    expect(screen.getByText('Assume H exists.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Show hint/ })).toBeNull()
    await user.type(screen.getByLabelText('Your answer'), 'x')
    await user.click(screen.getByRole('button', { name: 'Reveal answer' }))
    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(api.course.gradeAnswer).toHaveBeenCalledWith('/ws', '/ws/L', 'a.md', 'q1', 'x', 1, 2)
  })
})
