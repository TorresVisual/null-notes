import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MasteryView } from './MasteryView'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({ api: { course: { courseMastery: vi.fn(), courseGame: vi.fn(), bossSitting: vi.fn() } } }))

const concept = {
  name: 'Halting',
  state: 'Developing',
  points: 3,
  successDays: 1,
  reasons: ['2 evidence attempts, 1 successes worth 3 points on 1 days'],
  evidence: [
    { id: 'a', t: '2026-12-01T10:00:00Z', kind: 'exercise', item: 'Study/X.md#q1', score: 1, by: 'check', points: 3 },
    { id: 'b', t: '2026-12-02T10:00:00Z', kind: 'exercise', item: 'Study/X.md#q2', score: 0.2, by: 'self', points: 0 },
  ],
  repeated: [{ item: 'Study/X.md#q2', kind: 'exercise', misses: 3, last: '2026-12-02T10:00:00Z' }],
  requires: [],
}

beforeEach(() => {
  useWorkspaceStore.setState({ path: '/ws', openTab: vi.fn() })
  vi.mocked(api.course.courseMastery).mockResolvedValue([concept] as never)
  vi.mocked(api.course.courseGame).mockResolvedValue(null)
})
afterEach(cleanup)

describe('MasteryView', () => {
  it('shows the state, why, and every score with its points', async () => {
    render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    const section = await screen.findByRole('region', { name: 'Concept Halting' })
    expect(within(section).getByText(/Developing · 3 points on 1 day/)).toBeTruthy()
    expect(within(section).getByText(/2 evidence attempts/)).toBeTruthy()
    const group = within(section).getByRole('group', { name: 'exercise evidence' })
    expect(within(group).getByText(/100% by automatic check → \+3 points/)).toBeTruthy()
    expect(within(group).getByText(/20% by your own grade → no points/)).toBeTruthy()
    expect(screen.getByLabelText('Course overview').textContent).toContain('Developing: 1')
  })

  it('draws the concept map with each concept locked, in progress or mastered', async () => {
    const other = { ...concept, name: 'Diagonalisation', state: 'Unfamiliar', evidence: [], repeated: [], requires: ['Halting'] }
    vi.mocked(api.course.courseMastery).mockResolvedValue([{ ...concept, requires: [] }, { ...other, state: 'Mastered' }, { ...other, name: 'Rice', state: 'Unfamiliar', requires: ['Halting', 'Diagonalisation'] }] as never)
    render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    const map = await screen.findByRole('img', { name: 'Concept map' })
    const skill = (name: string) => within(map).getByText(name).closest('g')?.getAttribute('data-skill')
    expect([skill('Halting'), skill('Diagonalisation'), skill('Rice')]).toEqual(['in-progress', 'mastered', 'in-progress'])
  })

  it('lists repeated mistakes under their concept', async () => {
    render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    const section = await screen.findByRole('region', { name: 'Concept Halting' })
    const group = within(section).getByRole('group', { name: 'Repeated mistakes' })
    expect(within(group).getByText(/exercise · missed 3 times · last 2026-12-02/)).toBeTruthy()
  })

  it('opens the item behind a row', async () => {
    const onClose = vi.fn()
    render(<MasteryView coursePath="/ws/Logic" onClose={onClose} />)
    await userEvent.click(await screen.findByRole('button', { name: '2026-12-01' }))
    expect(useWorkspaceStore.getState().openTab).toHaveBeenCalledWith('/ws/Logic/Study/X.md')
    expect(onClose).toHaveBeenCalled()
  })

  it('shows level, XP gains and quests, and nothing when switched off', async () => {
    vi.mocked(api.course.courseGame).mockResolvedValue({
      xp: 3,
      level: 1,
      streakDays: 1,
      gains: [{ attempt: 'a1', t: '2026-12-01T10:00:00Z', kind: 'exercise', item: 'Study/X.md#q1', xp: 3 }],
      quests: [{ name: 'Halting', score: 4, reasons: ['Learning: 1 evidence attempts'] }],
      bosses: [],
    } as never)
    const { unmount } = render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    const progress = await screen.findByRole('region', { name: 'Progress' })
    expect(within(progress).getByText(/Level 1/)).toBeTruthy()
    expect(within(within(progress).getByRole('group', { name: 'XP gains' })).getByText(/\+3 XP for a exercise/)).toBeTruthy()
    expect(within(progress).getByRole('group', { name: "Today's quests" })).toBeTruthy()
    unmount()

    vi.mocked(api.course.courseGame).mockResolvedValue(null)
    render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    await screen.findByRole('region', { name: 'Concept Halting' })
    expect(screen.queryByRole('region', { name: 'Progress' })).toBeNull()
  })

  it('offers an unlocked boss fight and shows a locked one with what it waits on', async () => {
    vi.mocked(api.course.courseGame).mockResolvedValue({
      xp: 0,
      level: 1,
      streakDays: 0,
      gains: [],
      quests: [],
      bosses: [
        { lecture: 'Lecture 01', level: 3, unlocked: true, waiting: [] },
        { lecture: 'Lecture 02', level: 1, unlocked: false, waiting: ['Sorting'] },
      ],
    } as never)
    render(<MasteryView coursePath="/ws/Logic" onClose={() => {}} />)
    const bosses = within(await screen.findByRole('group', { name: 'Boss fights' }))
    expect(bosses.getByRole('button', { name: 'Fight Lecture 01' })).toBeTruthy()
    expect(bosses.getByText('Level 3')).toBeTruthy()
    expect(bosses.queryByRole('button', { name: 'Fight Lecture 02' })).toBeNull()
    expect(bosses.getByText(/Lecture 02: locked until Sorting reaches Developing/)).toBeTruthy()
  })
})
