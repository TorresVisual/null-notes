import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CourseOverview } from './CourseOverview'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'
import { confirm, open, save } from '@tauri-apps/plugin-dialog'
import { promptText } from '../store/promptDialog'

vi.mock('../lib/tauri', () => ({
  api: {
    course: {
      list: vi.fn(),
      attachMaterial: vi.fn(),
      planLecture: vi.fn(),
      processLecture: vi.fn(),
      cancelProcessLecture: vi.fn(),
      importPastExam: vi.fn(),
      listPastExams: vi.fn(),
      generateGlossary: vi.fn(),
      exportAnki: vi.fn(),
      create: vi.fn(),
      setAi: vi.fn(),
      extractConcepts: vi.fn(),
      generate: vi.fn(),
    },
  },
}))

vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))

const importLecture = vi.fn()
vi.mock('../hooks/useImportLecture', () => ({ useImportLecture: () => importLecture }))

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn(), confirm: vi.fn() }))
vi.mock('../hooks/useWorkspace', () => ({ refreshTree: vi.fn() }))
vi.mock('../store/promptDialog', () => ({ promptText: vi.fn() }))

const course = {
  path: '/ws/Logic',
  name: 'Logic',
  language: 'de',
  codeLanguage: 'pseudocode',
  ai: true,
  lectures: [
    { path: '/ws/Logic/Basics.md', title: 'Basics', number: 1, materials: ['sheet.pdf'] },
    { path: '/ws/Logic/Equivalence.md', title: 'Equivalence', number: 3, materials: [] },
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

  it('lists the materials of a lecture and attaches picked files', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(open).mockResolvedValue(['/tmp/notes.txt'])
    render(<CourseOverview onClose={vi.fn()} />)

    const list = await screen.findByRole('list', { name: 'Materials of Basics' })
    expect(list).toHaveTextContent('sheet.pdf')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Attach files to Basics' }))

    await waitFor(() =>
      expect(api.course.attachMaterial).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics.md', '/tmp/notes.txt'),
    )
    await waitFor(() => expect(api.course.list).toHaveBeenCalledTimes(2))
  })

  it('keeps Process disabled until the course opts in to AI', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Process Basics' })).toBeDisabled()
  })

  it('shows the model runs before starting and runs nothing until confirmed', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.planLecture).mockResolvedValue({
      steps: [
        { step: 'draft', runs: 2 },
        { step: 'check', runs: 2 },
      ],
      runs: 4,
    })
    vi.mocked(api.course.processLecture).mockResolvedValue({
      stop: 'review',
      steps: ['draft', 'check'],
      flags: [],
      concepts: null,
      notesPath: null,
      costUsd: 0.1,
    })
    render(<CourseOverview onClose={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Process Basics' }))
    expect(await screen.findByText(/4 model runs/)).toBeInTheDocument()
    expect(api.course.processLecture).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(api.course.processLecture).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics.md'))
    expect(await screen.findByText(/Review the draft/)).toBeInTheDocument()
  })

  it('cancel stops the chain and says what is kept', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.planLecture).mockResolvedValue({ steps: [{ step: 'draft', runs: 2 }], runs: 2 })
    let finish: (o: Awaited<ReturnType<typeof api.course.processLecture>>) => void = () => {}
    vi.mocked(api.course.processLecture).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<CourseOverview onClose={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Process Basics' }))
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(api.course.cancelProcessLecture).toHaveBeenCalledWith('/ws/Logic/Basics.md')

    finish({ stop: 'cancelled', steps: [], flags: [], concepts: null, notesPath: null, costUsd: 0 })
    expect(await screen.findByText(/kept as a draft/)).toBeInTheDocument()
  })

  it('cancel opens the partial draft for review, but only when one was written', async () => {
    const openTab = vi.fn()
    useWorkspaceStore.setState({ openTab })
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.planLecture).mockResolvedValue({ steps: [{ step: 'draft', runs: 2 }], runs: 2 })
    vi.mocked(api.course.processLecture).mockResolvedValue({
      stop: 'cancelled',
      steps: [],
      flags: [],
      concepts: null,
      notesPath: '/ws/Logic/Basics Notes.md',
      costUsd: 0.05,
    })
    const onClose = vi.fn()
    render(<CourseOverview onClose={onClose} />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Process Basics' }))
    await user.click(await screen.findByRole('button', { name: 'Start' }))

    await waitFor(() => expect(openTab).toHaveBeenCalledWith('/ws/Logic/Basics Notes.md'))
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps Import and process disabled until the course opts in to AI', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Import and process' })).toBeDisabled()
  })

  it('imports a PDF, then shows the import step and model runs before processing', async () => {
    const imported = { ...course, lectures: [...course.lectures, { path: '/ws/Logic/New.md', title: 'New', number: 4, materials: [] }] }
    vi.mocked(api.course.list).mockResolvedValueOnce([course]).mockResolvedValue([imported])
    importLecture.mockResolvedValue('/ws/Logic/New.md')
    vi.mocked(api.course.planLecture).mockResolvedValue({ steps: [{ step: 'draft', runs: 2 }], runs: 2 })
    vi.mocked(api.course.processLecture).mockResolvedValue({
      stop: 'review',
      steps: ['draft'],
      flags: [],
      concepts: null,
      notesPath: null,
      costUsd: 0,
    })
    render(<CourseOverview onClose={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Import and process' }))
    expect(importLecture).toHaveBeenCalledWith('/ws/Logic')
    await waitFor(() => expect(api.course.planLecture).toHaveBeenCalledWith('/ws', '/ws/Logic/New.md'))
    expect(await screen.findByText(/Importing the PDF \(0\)/)).toBeInTheDocument()
    expect(screen.getByText(/2 model runs/)).toBeInTheDocument()
    expect(api.course.processLecture).not.toHaveBeenCalled()
    await waitFor(() => expect(api.course.list).toHaveBeenCalledTimes(2))

    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(api.course.processLecture).toHaveBeenCalledWith('/ws', '/ws/Logic/New.md'))
  })

  it('does nothing further when the import fails or is cancelled', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    importLecture.mockResolvedValue(null)
    render(<CourseOverview onClose={vi.fn()} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Import and process' }))
    await waitFor(() => expect(importLecture).toHaveBeenCalled())
    expect(api.course.planLecture).not.toHaveBeenCalled()
  })

  it('imports a past exam from picked files and points to the item review', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(open).mockResolvedValue(['/tmp/Exam 2023.pdf'])
    vi.mocked(api.course.importPastExam).mockResolvedValue({ written: 4, kept: 0 })
    render(<CourseOverview onClose={vi.fn()} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Import past exam' }))

    await waitFor(() => expect(api.course.importPastExam).toHaveBeenCalledWith('/ws', '/ws/Logic', ['/tmp/Exam 2023.pdf']))
    expect(await screen.findByText(/4 exam question drafts written/)).toBeInTheDocument()
  })

  it('builds the glossary of a course and opens it', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.generateGlossary).mockResolvedValue({
      id: '1',
      title: 'Logic Glossary',
      path: '/ws/Logic Glossary.md',
      workspace: '/ws',
      updatedAt: 0,
    })
    const onClose = vi.fn()
    render(<CourseOverview onClose={onClose} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Glossary' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(api.course.generateGlossary).toHaveBeenCalledWith('/ws', '/ws/Logic')
  })

  it('exports the flashcards to the file the user picks', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(save).mockResolvedValue('/tmp/cards.txt')
    vi.mocked(api.course.exportAnki).mockResolvedValue({ cards: 3, skipped: 1 })
    render(<CourseOverview onClose={vi.fn()} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Export to Anki' }))

    expect(await screen.findByText(/3 cards exported.*1 image card left out/)).toBeInTheDocument()
    expect(api.course.exportAnki).toHaveBeenCalledWith('/ws', '/ws/Logic', '/tmp/cards.txt')
  })

  it('keeps Import past exam disabled until the course opts in to AI', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Import past exam' })).toBeDisabled()
  })
})

describe('CourseOverview setup and generation', () => {
  async function show(ai = true) {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai }])
    render(<CourseOverview onClose={vi.fn()} />)
    await screen.findByText('Logic')
    return userEvent.setup()
  }

  it('creates a course at the workspace root', async () => {
    vi.mocked(promptText).mockResolvedValueOnce('Algebra').mockResolvedValueOnce('auto')
    vi.mocked(api.course.create).mockResolvedValue('/ws/Algebra')
    const user = await show()
    await user.click(screen.getByRole('button', { name: 'New course' }))
    await waitFor(() => expect(api.course.create).toHaveBeenCalledWith('/ws', '/ws', 'Algebra', undefined))
  })

  it('turns AI on only after the user accepts what is sent', async () => {
    vi.mocked(confirm).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const user = await show(false)
    await user.click(screen.getByRole('checkbox', { name: 'AI' }))
    expect(vi.mocked(confirm).mock.calls[0]?.[0]).toMatch(/Anthropic/)
    expect(api.course.setAi).not.toHaveBeenCalled()
    await user.click(screen.getByRole('checkbox', { name: 'AI' }))
    await waitFor(() => expect(api.course.setAi).toHaveBeenCalledWith('/ws', '/ws/Logic', true))
  })

  it('turns AI off without asking', async () => {
    const user = await show(true)
    await user.click(screen.getByRole('checkbox', { name: 'AI' }))
    await waitFor(() => expect(api.course.setAi).toHaveBeenCalledWith('/ws', '/ws/Logic', false))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('generates study items from the lecture notes', async () => {
    vi.mocked(api.course.generate).mockResolvedValue({ written: 2, kept: 0 })
    const user = await show()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Generate for Basics' }), 'exercises')
    expect(api.course.generate).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics Notes.md', 'exercises')
    expect(await screen.findByText(/2 exercise drafts written/)).toBeInTheDocument()
  })

  it('cannot generate while AI is off', async () => {
    await show(false)
    expect(screen.getByRole('combobox', { name: 'Generate for Basics' })).toBeDisabled()
  })

  it('extracts concepts from the lecture notes', async () => {
    vi.mocked(api.course.extractConcepts).mockResolvedValue({ written: 1, kept: 0 })
    const user = await show()
    await user.click(screen.getByRole('button', { name: 'Extract concepts from Basics' }))
    expect(api.course.extractConcepts).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics Notes.md')
  })
})
