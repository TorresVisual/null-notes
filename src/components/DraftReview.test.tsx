import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DraftReview } from './DraftReview'
import { useWorkspaceStore } from '../store/workspace'
import { useNotesStore } from '../store/notes'
import { useDraftOverrides } from '../store/draftOverrides'
import { api } from '../lib/tauri'

vi.mock('../lib/tauri', () => ({
  api: {
    notes: { open: vi.fn() },
    pdf: { readSlide: vi.fn() },
    course: { draftVersions: vi.fn(), recordDraftVersion: vi.fn(), approveDraft: vi.fn(), draftFlags: vi.fn(), judgeDraft: vi.fn(), saveEvalCandidate: vi.fn() },
  },
}))

const note = { content: '', save: vi.fn(), flush: vi.fn(), isLoading: false }
vi.mock('../hooks/useNote', () => ({ useNote: () => note }))

vi.mock('../editor/extensions/NoteEmbedView', () => ({
  EmbedBody: ({ markdown }: { markdown: string }) => <div data-testid="body">{markdown}</div>,
}))

const DRAFT =
  '---\nstatus: draft\nslides: L3\n---\n\n# Halting\n\n' +
  '<!--s1-->\nIntro draft.\n\n' +
  '<!--s2-->\nProof draft.\n'
const EARLIER = DRAFT.replace('Proof draft.', 'Proof earlier.')
const SLIDES = '<!--s1-->\nIntro slide\n\n<!--s2-->\nProof slide\n'

beforeEach(() => {
  useDraftOverrides.setState({ byPath: {} })
  useWorkspaceStore.setState({ path: '/ws' })
  useNotesStore.setState({ notes: [{ path: '/ws/L3.md', title: 'L3' }] } as never)
  note.content = DRAFT
  note.save.mockReset()
  note.flush.mockResolvedValue(undefined)
  vi.mocked(api.notes.open).mockResolvedValue(SLIDES)
  // No stored PDF: the extracted slide text stands in.
  vi.mocked(api.pdf.readSlide).mockRejectedValue('no source.pdf')
  vi.mocked(api.course.draftVersions).mockResolvedValue([EARLIER, DRAFT])
  vi.mocked(api.course.recordDraftVersion).mockResolvedValue(undefined)
  vi.mocked(api.course.approveDraft).mockResolvedValue(undefined)
  vi.mocked(api.course.draftFlags).mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const section = (name: string) => screen.getByRole('region', { name })
const next = () => userEvent.setup().click(screen.getByRole('button', { name: 'Next section' }))

describe('DraftReview', () => {
  it('shows the stored slide page of the section', async () => {
    vi.mocked(api.pdf.readSlide).mockImplementation((_ws, _path, page) => Promise.resolve(`PAGE${page}`))
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    expect(await screen.findByRole('img', { name: 'Slide s1' })).toHaveAttribute('src', 'data:image/png;base64,PAGE1')
    expect(api.pdf.readSlide).toHaveBeenCalledWith('/ws', '/ws/L3.md', 1)
    await next()
    expect(await screen.findByRole('img', { name: 'Slide s2' })).toHaveAttribute('src', 'data:image/png;base64,PAGE2')
  })

  it('shows one section at a time and moves on once it is approved', async () => {
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await screen.findByText('Intro slide')
    expect(screen.queryByRole('region', { name: 'Section s2' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Approve' }))
    expect(section('Section s2')).toBeInTheDocument()
  })

  it('shows each section beside the slides it cites', async () => {
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await screen.findByText('Intro slide')
    await next()
    await screen.findByText('Proof slide')
    const s2 = within(section('Section s2'))
    expect(s2.getByText('Proof slide')).toBeInTheDocument()
    expect(s2.getByText(/Proof draft\./)).toBeInTheDocument()
  })

  it('saves a section as a candidate test case', async () => {
    vi.mocked(api.course.saveEvalCandidate).mockResolvedValue('/data/eval-candidates/c1')
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await screen.findByText('Intro slide')
    await next()
    await userEvent.click(within(section('Section s2')).getByRole('button', { name: 'Save as test case' }))
    expect(api.course.saveEvalCandidate).toHaveBeenCalledWith('/ws', '/ws/L3.md', expect.stringContaining('Proof draft.'))
    expect(await screen.findByText(/\/data\/eval-candidates\/c1/)).toBeInTheDocument()
  })

  it('compares with the previous version on its own tab', async () => {
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await userEvent.setup().click(await screen.findByRole('tab', { name: 'Previous version' }))
    await next()
    expect(within(section('Section s2')).getByText(/Proof earlier\./)).toBeInTheDocument()
  })

  it('approves a section only when asked, and the note only once all are approved', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<DraftReview path="/ws/Halting.md" onClose={onClose} />)
    const approveNote = await screen.findByRole('button', { name: 'Approve note' })
    expect(approveNote).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(approveNote).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(approveNote).toBeEnabled()
    expect(api.course.approveDraft).not.toHaveBeenCalled()

    await user.click(approveNote)
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(api.course.approveDraft).toHaveBeenCalledWith('/ws', '/ws/Halting.md', '/ws/L3.md', [])
  })

  it('rejecting restores the previous section and keeps the rejected text in history', async () => {
    note.content = DRAFT.replace('Intro draft.', 'Edited by hand.')
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await screen.findByRole('tab', { name: 'Previous version' })
    await next()
    await userEvent.setup().click(within(section('Section s2')).getByRole('button', { name: 'Reject' }))

    await waitFor(() => expect(note.save).toHaveBeenCalled())
    expect(api.course.recordDraftVersion).toHaveBeenCalledWith('/ws', '/ws/Halting.md', note.content)
    const saved = note.save.mock.calls[0]?.[0] as string
    expect(saved).toContain('Proof earlier.')
    expect(saved).toContain('Edited by hand.')
  })

  it('does not add a version when the rejected text is already the latest one', async () => {
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await screen.findByRole('tab', { name: 'Previous version' })
    await next()
    await userEvent.setup().click(within(section('Section s2')).getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(note.save).toHaveBeenCalled())
    expect(api.course.recordDraftVersion).not.toHaveBeenCalled()
  })

  it('edits the words of a section and saves only that', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<DraftReview path="/ws/Halting.md" onClose={onClose} />)
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const box = screen.getByRole('textbox', { name: 'Section text' })
    expect(box).toHaveValue('Intro draft.')

    await user.clear(box)
    await user.type(box, 'Better words.{ArrowLeft}')
    await user.keyboard('{Escape}')
    expect(section('Section s1')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(note.save).toHaveBeenCalledWith(DRAFT.replace('Intro draft.', 'Better words.'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('does not save over a section that changed while it was being edited', async () => {
    const user = userEvent.setup()
    render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    note.content = DRAFT.replace('Intro draft.', 'Changed on disk.')
    await user.type(screen.getByRole('textbox'), ' More.')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(note.save).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toHaveValue('Intro draft. More.')
    expect(screen.getByRole('alert')).toHaveTextContent('changed while you were editing')
  })

  describe('cutting', () => {
    beforeEach(() => note.save.mockImplementation((next: string) => void (note.content = next)))

    it('cuts a section that is not needed, counts it done and can undo it', async () => {
      const user = userEvent.setup()
      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await user.click(await screen.findByRole('button', { name: 'Not needed' }))
      expect(note.content).toContain('<!--s1-->\n<!--cut-->')
      expect(note.content).not.toContain('Intro draft.')
      expect(section('Section s2')).toBeInTheDocument()
      expect(screen.getByText('1 of 2 sections approved')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Previous section' }))
      await user.click(screen.getByRole('button', { name: 'Undo cut' }))
      expect(note.content).toBe(DRAFT)
    })

    it('cuts a single block', async () => {
      note.content = DRAFT.replace('Intro draft.', 'Keep me.\n\nDrop me.')
      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Cut: Drop me.' }))
      expect(note.content).toContain('Keep me.')
      expect(note.content).not.toContain('Drop me.')
    })
  })

  describe('fidelity flags', () => {
    const check = { key: 'check:s2:number:42', layer: 'check', anchor: 's2', kind: 'number', severity: null, text: '42' } as const
    const judge = { key: 'judge:s1:invention:x', layer: 'judge', anchor: 's1', kind: 'invention', severity: 'high', text: 'claims x' } as const

    async function approveAllSections(user: ReturnType<typeof userEvent.setup>) {
      for (const name of ['Section s1', 'Section s2']) {
        expect(section(name)).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: 'Approve' }))
      }
    }

    it('shows a flag inside its section and blocks Approve note until it is overridden', async () => {
      vi.mocked(api.course.draftFlags).mockResolvedValue([check])
      const user = userEvent.setup()
      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await screen.findByRole('button', { name: '1 flag to resolve' })
      await approveAllSections(user)
      const approveNote = screen.getByRole('button', { name: 'Approve note' })
      expect(approveNote).toBeDisabled()

      await user.click(screen.getByRole('button', { name: '1 flag to resolve' }))
      expect(within(section('Section s2')).getByText(/Check · s2 · number: 42/)).toBeInTheDocument()
      await user.click(within(section('Section s2')).getByRole('button', { name: 'Override' }))
      expect(approveNote).toBeEnabled()
      await user.click(approveNote)
      await waitFor(() =>
        expect(api.course.approveDraft).toHaveBeenCalledWith('/ws', '/ws/Halting.md', '/ws/L3.md', [check.key]),
      )
    })

    it('overrides every open flag at once and remembers it after the review closes', async () => {
      const second = { ...judge, text: 'claims y' }
      vi.mocked(api.course.draftFlags).mockResolvedValue([check])
      vi.mocked(api.course.judgeDraft).mockResolvedValue([judge, second])
      const user = userEvent.setup()
      const first = render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await user.click(await screen.findByRole('button', { name: 'Run AI check' }))
      await user.click(await screen.findByRole('button', { name: 'Override all' }))
      expect(screen.queryByRole('button', { name: /to resolve/ })).not.toBeInTheDocument()
      first.unmount()

      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await approveAllSections(user)
      await user.click(screen.getByRole('button', { name: 'Approve note' }))
      await waitFor(() =>
        expect(api.course.approveDraft).toHaveBeenCalledWith('/ws', '/ws/Halting.md', '/ws/L3.md', [check.key]),
      )
    })

    it('adds the AI check flags on request and gates on them too', async () => {
      vi.mocked(api.course.judgeDraft).mockResolvedValue([judge])
      const user = userEvent.setup()
      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await user.click(await screen.findByRole('button', { name: 'Run AI check' }))
      await within(section('Section s1')).findByText(/AI · s1 · invention \(high\): claims x/)
      await approveAllSections(user)
      expect(screen.getByRole('button', { name: 'Approve note' })).toBeDisabled()
    })

    it('reports why the AI check could not run', async () => {
      vi.mocked(api.course.judgeDraft).mockRejectedValue('AI is off for this course.')
      render(<DraftReview path="/ws/Halting.md" onClose={vi.fn()} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Run AI check' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('AI is off for this course.')
    })
  })
})
