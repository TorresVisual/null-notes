import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CourseOverview } from './CourseOverview'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'
import { confirm, open, save } from '@tauri-apps/plugin-dialog'
import { promptText } from '../store/promptDialog'
import { useLectureRunStore } from '../store/lectureRun'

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
      markWorkspace: vi.fn(),
      setAi: vi.fn(),
      extractConcepts: vi.fn(),
      generate: vi.fn(),
      status: vi.fn(async () => []),
      courseMastery: vi.fn(async () => []),
      lessonPrompt: vi.fn(),
    },
  },
}))

const events = new Map<string, (e: { payload: unknown }) => void>()
const emit = (name: string, payload: unknown) => act(() => events.get(name)?.({ payload }))
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, handler: (e: { payload: unknown }) => void) => {
    events.set(name, handler)
    return () => events.delete(name)
  }),
}))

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

async function choose(menu: string, item: string, user = userEvent.setup()) {
  await user.click(await screen.findByRole('button', { name: `More actions for ${menu}` }))
  await user.click(await screen.findByRole('menuitem', { name: item }))
}

const disabledItem = async (menu: string, item: string) => {
  await userEvent.setup().click(await screen.findByRole('button', { name: `More actions for ${menu}` }))
  expect(await screen.findByRole('menuitem', { name: item })).toHaveAttribute('aria-disabled', 'true')
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useLectureRunStore.setState({ run: null })
  events.clear()
})

describe('CourseOverview', () => {
  it('hints how to start when the workspace has no course', async () => {
    vi.mocked(api.course.list).mockResolvedValue([])
    render(<CourseOverview onClose={vi.fn()} />)
    expect(await screen.findByText(/No courses yet/)).toBeInTheDocument()
  })

  it('lists lectures in order', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    render(<CourseOverview onClose={vi.fn()} />)

    await screen.findByRole('heading', { name: 'Logic' })
    const rows = screen.getAllByRole<HTMLTableRowElement>('row').slice(1)
    expect(rows.map((r) => r.cells[0]?.textContent)).toEqual(['1', '3'])
  })

  it('opens a lecture as a tab and closes', async () => {
    const openTab = vi.fn()
    useWorkspaceStore.setState({ openTab })
    vi.mocked(api.course.list).mockResolvedValue([course])
    const onClose = vi.fn()
    render(<CourseOverview onClose={onClose} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Equivalence' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(openTab).toHaveBeenCalledWith('/ws/Logic/Equivalence.md')
  })

  it('lists the materials of a lecture and attaches picked files', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(open).mockResolvedValue(['/tmp/notes.txt'])
    render(<CourseOverview onClose={vi.fn()} />)

    const list = await screen.findByRole('list', { name: 'Materials of Basics' })
    expect(list).toHaveTextContent('sheet.pdf')
    await choose('Basics', 'Attach files')

    await waitFor(() =>
      expect(api.course.attachMaterial).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics.md', '/tmp/notes.txt'),
    )
    await waitFor(() => expect(api.course.list).toHaveBeenCalledTimes(2))
  })

  it('keeps Process disabled until the course opts in to AI', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    render(<CourseOverview onClose={vi.fn()} />)

    await disabledItem('Basics', 'Process lecture')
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

    await choose('Basics', 'Process lecture', user)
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

    await choose('Basics', 'Process lecture', user)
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

    await choose('Basics', 'Process lecture', user)
    await user.click(await screen.findByRole('button', { name: 'Start' }))

    await waitFor(() => expect(openTab).toHaveBeenCalledWith('/ws/Logic/Basics Notes.md'))
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps showing what the model says, and can cancel, after being closed and reopened', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.planLecture).mockResolvedValue({ steps: [{ step: 'draft', runs: 1 }], runs: 1 })
    let fail: (reason: string) => void = () => {}
    vi.mocked(api.course.processLecture).mockReturnValue(new Promise((_, reject) => (fail = reject)))
    const first = render(<CourseOverview onClose={vi.fn()} />)
    const user = userEvent.setup()

    await choose('Basics', 'Process lecture', user)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await waitFor(() => expect(api.course.processLecture).toHaveBeenCalled())
    const path = '/ws/Logic/Basics.md'
    emit('lecture-process', { path, event: { step: 'draft', done: 0, total: 1, costUsd: 0 } })
    emit('lecture-output', { path, kind: 'thinking', text: 'Weighing the ' })
    first.unmount()
    emit('lecture-output', { path, kind: 'thinking', text: 'slides' })
    emit('lecture-output', { path, kind: 'output', text: '{"markdown": "# One\\nTwo' })
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByText('Weighing the slides')).toBeInTheDocument()
    expect(screen.getByText(/# One/).textContent).toContain('# One\nTwo')
    expect(screen.getByText(/Basics · Drafting notes · 0:0\d/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.course.cancelProcessLecture).toHaveBeenCalledWith(path)

    await act(async () => fail('the Claude CLI timed out after 600 s'))
    expect(screen.getByRole('alert')).toHaveTextContent('timed out after 600 s')
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps Import lecture disabled until the course opts in to AI', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Import lecture' })).toBeDisabled()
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

    await user.click(await screen.findByRole('button', { name: 'Import lecture' }))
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

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Import lecture' }))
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
    await screen.findByRole('heading', { name: 'Logic' })
    return userEvent.setup()
  }

  it('creates a course at the workspace root', async () => {
    vi.mocked(promptText).mockResolvedValueOnce('Algebra').mockResolvedValueOnce('auto')
    vi.mocked(api.course.create).mockResolvedValue('/ws/Algebra')
    const user = await show()
    await user.click(screen.getByRole('button', { name: 'New course' }))
    await waitFor(() => expect(api.course.create).toHaveBeenCalledWith('/ws', '/ws', 'Algebra', undefined))
  })

  it('offers no New course when the workspace is itself the course', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, path: '/ws' }])
    render(<CourseOverview onClose={vi.fn()} />)
    await screen.findByRole('heading', { name: 'Logic' })
    expect(screen.queryByRole('button', { name: 'New course' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make this workspace a course' })).not.toBeInTheDocument()
  })

  it('makes a workspace without courses a course itself', async () => {
    vi.mocked(api.course.list).mockResolvedValue([])
    render(<CourseOverview onClose={vi.fn()} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Make this workspace a course' }))
    await waitFor(() => expect(api.course.markWorkspace).toHaveBeenCalledWith('/ws'))
    expect(screen.queryByRole('button', { name: 'New course' })).not.toBeInTheDocument()
  })

  it('turns AI on only after the user accepts what is sent', async () => {
    vi.mocked(confirm).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const user = await show(false)
    await user.click(screen.getByRole('checkbox', { name: 'AI for this course' }))
    expect(vi.mocked(confirm).mock.calls[0]?.[0]).toMatch(/Anthropic/)
    expect(api.course.setAi).not.toHaveBeenCalled()
    await user.click(screen.getByRole('checkbox', { name: 'AI for this course' }))
    await waitFor(() => expect(api.course.setAi).toHaveBeenCalledWith('/ws', '/ws/Logic', true))
  })

  it('turns AI off without asking', async () => {
    const user = await show(true)
    await user.click(screen.getByRole('checkbox', { name: 'AI for this course' }))
    await waitFor(() => expect(api.course.setAi).toHaveBeenCalledWith('/ws', '/ws/Logic', false))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('generates study items from the lecture notes', async () => {
    vi.mocked(api.course.generate).mockResolvedValue({ written: 2, kept: 0 })
    const user = await show()
    await choose('Basics', 'Generate exercises', user)
    expect(api.course.generate).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics Notes.md', 'exercises')
    expect(await screen.findByText(/2 exercise drafts written/)).toBeInTheDocument()
  })

  it('cannot generate while AI is off', async () => {
    await show(false)
    await disabledItem('Basics', 'Generate exercises')
  })

  it('extracts concepts from the lecture notes', async () => {
    vi.mocked(api.course.extractConcepts).mockResolvedValue({ written: 1, kept: 0 })
    const user = await show()
    await choose('Basics', 'Extract concepts', user)
    expect(api.course.extractConcepts).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics Notes.md')
  })
})

describe('CourseOverview lecture status', () => {
  const base = { concepts: 0, conceptDrafts: 0, items: 0, itemDrafts: 0 }

  it('shows where each lecture stands and takes its next step', async () => {
    const openTab = vi.fn()
    useWorkspaceStore.setState({ openTab })
    vi.mocked(api.course.list).mockResolvedValue([course])
    vi.mocked(api.course.status).mockResolvedValue([
      { ...base, path: '/ws/Logic/Basics.md', notes: 'approved', concepts: 18, items: 42 },
      { ...base, path: '/ws/Logic/Equivalence.md', notes: 'draft' },
    ])
    render(<CourseOverview onClose={vi.fn()} />)

    expect(await screen.findByRole('row', { name: /Basics.*Approved.*18.*42/ })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Review draft' }))
    expect(openTab).toHaveBeenCalledWith('/ws/Logic/Equivalence Notes.md')
  })

  it('shows one course at a time', async () => {
    vi.mocked(api.course.list).mockResolvedValue([course, { ...course, path: '/ws/Algebra', name: 'Algebra', lectures: [] }])
    render(<CourseOverview onClose={vi.fn()} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Algebra' }))

    expect(screen.getByRole('heading', { name: 'Algebra' })).toBeInTheDocument()
    expect(screen.getByText('No lectures yet.')).toBeInTheDocument()
    expect(api.course.status).toHaveBeenLastCalledWith('/ws', '/ws/Algebra')
  })
})

describe('CourseOverview lesson prompt', () => {
  it('copies the prompt of a lecture, with AI off too', async () => {
    vi.mocked(api.course.list).mockResolvedValue([{ ...course, ai: false }])
    vi.mocked(api.course.lessonPrompt).mockResolvedValue('Go through this note')
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    render(<CourseOverview onClose={vi.fn()} />)
    await choose('Basics', 'Copy lesson prompt', user)
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Go through this note'))
    expect(api.course.lessonPrompt).toHaveBeenCalledWith('/ws', '/ws/Logic/Basics.md')
    cleanup()
  })
})
