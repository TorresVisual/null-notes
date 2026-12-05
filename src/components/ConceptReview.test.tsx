import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConceptReview } from './ConceptReview'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: { course: { conceptDrafts: vi.fn(), approveConcept: vi.fn(), rejectConcept: vi.fn() } },
}))

const flag = { key: 'check::invented:Poisson limit', layer: 'check' as const, anchor: '', kind: 'invented', severity: null, text: 'Poisson limit' }
const clean = { path: '/ws/L/Concepts/A.md', name: 'A', definition: 'Defined.', lecture: 'L3', flags: [] }
const invented = { path: '/ws/L/Concepts/P.md', name: 'Poisson limit', definition: 'Made up.', lecture: 'L3', flags: [flag] }

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws' })
  vi.mocked(api.course.conceptDrafts).mockResolvedValue([clean, invented])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ConceptReview', () => {
  it('blocks a flagged concept until its flag is overridden, then sends the override', async () => {
    const user = userEvent.setup()
    render(<ConceptReview coursePath="/ws/L" onClose={vi.fn()} />)
    const section = await screen.findByRole('region', { name: 'Concept Poisson limit' })
    const approve = section.querySelector('button.trash-action') as HTMLButtonElement
    expect(approve).toBeDisabled()
    expect(section).toHaveTextContent('name appears nowhere in the lecture note')

    await user.click(screen.getByRole('button', { name: 'Override' }))
    await user.click(approve)
    expect(api.course.approveConcept).toHaveBeenCalledWith('/ws', '/ws/L', invented.path, [flag.key])
  })

  it('rejects a concept through the backend', async () => {
    const user = userEvent.setup()
    render(<ConceptReview coursePath="/ws/L" onClose={vi.fn()} />)
    const section = await screen.findByRole('region', { name: 'Concept A' })
    await user.click(section.querySelector('button.danger') as HTMLElement)
    expect(api.course.rejectConcept).toHaveBeenCalledWith('/ws', '/ws/L', clean.path)
  })
})
