import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ItemReview } from './ItemReview'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: { course: { itemDrafts: vi.fn(), approveItem: vi.fn(), rejectItem: vi.fn(), editItem: vi.fn() } },
}))

const draft = {
  path: '/ws/L/Study/a.md',
  name: 'a',
  kind: 'recall',
  concepts: ['Halting'],
  source: 'ai',
  unverified: false,
  text: '---\ntype: recall\nstatus: draft\n---\n## q1\n\nWhy?\n',
}

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws' })
  vi.mocked(api.course.itemDrafts).mockResolvedValue([draft])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ItemReview', () => {
  it('approves and rejects through the backend, then reloads', async () => {
    const user = userEvent.setup()
    render(<ItemReview coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByRole('region', { name: 'Item a' })
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.course.approveItem).toHaveBeenCalledWith('/ws', '/ws/L', draft.path)
    await user.click(screen.getByRole('button', { name: 'Reject' }))
    expect(api.course.rejectItem).toHaveBeenCalledWith('/ws', '/ws/L', draft.path)
    expect(api.course.itemDrafts).toHaveBeenCalledTimes(3)
  })

  it('flags a draft whose solution could not be checked', async () => {
    vi.mocked(api.course.itemDrafts).mockResolvedValue([{ ...draft, unverified: true }])
    render(<ItemReview coursePath="/ws/L" onClose={vi.fn()} />)
    const item = await screen.findByRole('region', { name: 'Item a' })
    expect(item).toHaveTextContent('unverified')
  })

  it('shows no flag for a checked draft', async () => {
    render(<ItemReview coursePath="/ws/L" onClose={vi.fn()} />)
    const item = await screen.findByRole('region', { name: 'Item a' })
    expect(item).not.toHaveTextContent('unverified')
  })

  it('saves an edited text', async () => {
    const user = userEvent.setup()
    render(<ItemReview coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByRole('region', { name: 'Item a' })
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.type(screen.getByRole('textbox', { name: 'Edit a' }), '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.course.editItem).toHaveBeenCalledWith('/ws', '/ws/L', draft.path, `${draft.text}!`)
  })

  it('shows a refused edit and stays in the editor', async () => {
    vi.mocked(api.course.editItem).mockRejectedValue('type must be flashcard, recall, exercise or coding')
    const user = userEvent.setup()
    render(<ItemReview coursePath="/ws/L" onClose={vi.fn()} />)
    await screen.findByRole('region', { name: 'Item a' })
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('type must be')
    expect(screen.getByRole('textbox', { name: 'Edit a' })).toBeInTheDocument()
  })
})
