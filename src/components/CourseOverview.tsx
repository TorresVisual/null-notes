import { useEffect, useState } from 'react'
import { Paperclip, Play, Sparkles, X } from 'lucide-react'
import { listen } from '@tauri-apps/api/event'
import { confirm, open, save } from '@tauri-apps/plugin-dialog'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { CourseOverview as CourseSummary, LecturePlan, LectureProgress, LectureStep, StudyKind } from '../types'
import { promptText } from '../store/promptDialog'
import { refreshTree } from '../hooks/useWorkspace'
import { ConceptReview } from './ConceptReview'
import { MasteryView } from './MasteryView'
import { ItemReview } from './ItemReview'
import { RecallRunner } from './RecallRunner'
import { ExamRunner } from './ExamRunner'
import { useImportLecture } from '../hooks/useImportLecture'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

const STEP_NAMES: Record<LectureStep, string> = { draft: 'Drafting notes', check: 'Checking against slides', concepts: 'Extracting concepts' }

const STUDY_KINDS: Record<StudyKind, { menu: string; item: string }> = {
  recall: { menu: 'Recall questions', item: 'recall question' },
  exercises: { menu: 'Exercises', item: 'exercise' },
  flashcards: { menu: 'Flashcards', item: 'flashcard' },
}

const AI_DISCLOSURE = `Turn on AI for this course?

These are sent to Anthropic through your Claude CLI:
- slide text and slide images of the lecture being processed, and the drafts made from them
- when you generate study items or concepts: the whole of that lecture's notes, including what you added, and its concept names
- pictures and pseudocode you ask to have redrawn or traced
- study items and your answers, when you ask for a check
- past exams you import

Your other notes and other courses are not sent.`

// The notes drafted from a lecture's slides sit beside it.
const notesOf = (lecturePath: string) => lecturePath.replace(/\.md$/, ' Notes.md')

interface CourseOverviewProps {
  onClose: () => void
}

export function CourseOverview({ onClose }: CourseOverviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const openTab = useWorkspaceStore((s) => s.openTab)
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [reviewingItems, setReviewingItems] = useState<string | null>(null)
  const [practising, setPractising] = useState<string | null>(null)
  const [examining, setExamining] = useState<CourseSummary | null>(null)
  const [pastExams, setPastExams] = useState<string[]>([])
  const [mastery, setMastery] = useState<string | null>(null)

  const importLecture = useImportLecture()
  const [confirming, setConfirming] = useState<{ path: string; plan: LecturePlan; imported: boolean } | null>(null)
  const [processing, setProcessing] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    if (!processing) return
    const unlisten = listen<{ path: string; event: LectureProgress }>('lecture-process', ({ payload }) => {
      if (payload.path !== processing) return
      const { step, done, total, costUsd } = payload.event
      setStatus(`${STEP_NAMES[step]}: ${done} of ${total}${costUsd ? ` · $${costUsd.toFixed(2)}` : ''}`)
    })
    return () => void unlisten.then((off) => off())
  }, [processing])

  useEffect(() => {
    if (!workspace) return
    api.course.list(workspace).then(setCourses, (err) => setError(failure('load the courses', err)))
  }, [workspace])

  async function newCourse() {
    if (!workspace) return
    const name = await promptText('Course name:')
    if (!name) return
    const language = await promptText('Language of the lectures (de, en or auto):', 'auto')
    if (!language) return
    setError(null)
    try {
      await api.course.create(workspace, workspace, name, language === 'auto' ? undefined : language)
      await refreshTree()
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('create the course', err))
    }
  }

  async function setAi(coursePath: string, enabled: boolean) {
    if (!workspace) return
    setError(null)
    try {
      if (enabled && !(await confirm(AI_DISCLOSURE))) return
      await api.course.setAi(workspace, coursePath, enabled)
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('change the AI setting', err))
    }
  }

  async function generate(lecture: { path: string; title: string }, kind: StudyKind) {
    if (!workspace) return
    setError(null)
    setGenerating(true)
    const { item } = STUDY_KINDS[kind]
    setStatus(`Generating ${item}s from ${lecture.title}…`)
    try {
      const { written, kept } = await api.course.generate(workspace, notesOf(lecture.path), kind)
      setStatus(`${written} ${item} draft${written === 1 ? '' : 's'} written${kept ? `, ${kept} kept as they were` : ''}. Review them under Review items.`)
    } catch (err) {
      setStatus(null)
      setError(failure(`generate ${item}s`, err))
    } finally {
      setGenerating(false)
    }
  }

  async function attach(lecturePath: string) {
    if (!workspace) return
    try {
      const picked = await open({ multiple: true })
      if (!picked) return
      for (const file of Array.isArray(picked) ? picked : [picked]) {
        await api.course.attachMaterial(workspace, lecturePath, file)
      }
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('attach the files', err))
    }
  }

  async function importPastExam(coursePath: string) {
    if (!workspace) return
    setError(null)
    try {
      const picked = await open({ multiple: true, filters: [{ name: 'Exam', extensions: ['pdf', 'png'] }] })
      if (!picked) return
      setStatus('Importing the exam and checking it against its pages…')
      const report = await api.course.importPastExam(workspace, coursePath, Array.isArray(picked) ? picked : [picked])
      setStatus(`${report.written} exam question draft${report.written === 1 ? '' : 's'} written${report.kept ? `, ${report.kept} kept as they were` : ''}. Review them under Review items.`)
    } catch (err) {
      setStatus(null)
      setError(failure('import the exam', err))
    }
  }

  async function buildGlossary(coursePath: string) {
    if (!workspace) return
    setError(null)
    try {
      const note = await api.course.generateGlossary(workspace, coursePath)
      openLecture(note.path)
    } catch (err) {
      setError(failure('build the glossary', err))
    }
  }

  async function exportAnki(course: CourseSummary) {
    if (!workspace) return
    setError(null)
    setStatus(null)
    try {
      const dest = await save({ defaultPath: `${course.name} flashcards.txt`, filters: [{ name: 'Anki import', extensions: ['txt'] }] })
      if (!dest) return
      const { cards, skipped } = await api.course.exportAnki(workspace, course.path, dest)
      setStatus(`${cards} card${cards === 1 ? '' : 's'} exported. In Anki: File, Import.${skipped ? ` ${skipped} image card${skipped === 1 ? '' : 's'} left out.` : ''}`)
    } catch (err) {
      setError(failure('export the flashcards', err))
    }
  }

  async function openExam(course: CourseSummary) {
    if (!workspace) return
    setPastExams(await api.course.listPastExams(workspace, course.path).catch(() => []))
    setExamining(course)
  }

  async function extractConcepts(lecture: { path: string; title: string }, coursePath: string) {
    if (!workspace) return
    setError(null)
    setStatus(`Extracting concepts from ${lecture.title}…`)
    try {
      const report = await api.course.extractConcepts(workspace, notesOf(lecture.path))
      setStatus(`${report.written} concept draft${report.written === 1 ? '' : 's'} written${report.kept ? `, ${report.kept} kept as they were` : ''}.`)
      setReviewing(coursePath)
    } catch (err) {
      setStatus(null)
      setError(failure('extract the concepts', err))
    }
  }

  async function planLecture(lecture: { path: string }, imported = false) {
    if (!workspace) return
    setError(null)
    try {
      const plan = await api.course.planLecture(workspace, lecture.path)
      if (plan.runs === 0) setStatus('Nothing to run: this lecture waits for a review or hand edits.')
      else setConfirming({ path: lecture.path, plan, imported })
    } catch (err) {
      setError(failure('plan the lecture', err))
    }
  }

  async function importAndPlan(coursePath: string) {
    if (!workspace) return
    const path = await importLecture(coursePath)
    if (!path) return
    setCourses(await api.course.list(workspace))
    await planLecture({ path }, true)
  }

  async function processLecture(path: string, coursePath: string) {
    if (!workspace) return
    setConfirming(null)
    setProcessing(path)
    try {
      const outcome = await api.course.processLecture(workspace, path)
      const flags = outcome.flags.length ? `, ${outcome.flags.length} flag${outcome.flags.length === 1 ? '' : 's'} to look at` : ''
      setStatus(
        outcome.stop === 'cancelled'
          ? 'Stopped. What was produced is kept as a draft.'
          : `Done${flags}. Review the draft before the next step.`,
      )
      if (outcome.concepts) setReviewing(coursePath)
      else if (outcome.stop === 'cancelled' && outcome.notesPath) openLecture(outcome.notesPath)
    } catch (err) {
      setStatus(null)
      setError(failure('process the lecture', err))
    } finally {
      setProcessing(null)
    }
  }

  function openLecture(path: string) {
    openTab(path)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel course-overview" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Courses</h2>
          </DialogTitle>
          <button
            className="settings-panel-close"
            onClick={onClose}
            aria-label="Close courses"
            title="Close courses"
          >
            <X size={16} />
          </button>
        </div>

        <div className="settings-panel-body course-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {status && <p className="template-empty-hint" role="status">{status}</p>}
          {courses?.length === 0 && <p className="template-empty-hint">No courses yet.</p>}
          {courses?.map((course) => (
            <section key={course.path} className="course-section">
              <div className="course-head">
                <h3 className="course-name">{course.name}</h3>
                <label className="course-ai">
                  <input type="checkbox" checked={course.ai} onChange={(e) => void setAi(course.path, e.target.checked)} />
                  AI
                </label>
              </div>
              <div className="course-actions">
                <span className="course-action-label">Study</span>
                <div className="course-action-group">
                  <button className="dialog-action-primary" onClick={() => setPractising(course.path)}>
                    Practise
                  </button>
                  <button className="dialog-action" onClick={() => void openExam(course)}>
                    Mock exam
                  </button>
                  <button className="dialog-action" onClick={() => setMastery(course.path)}>
                    Mastery
                  </button>
                </div>
                <span className="course-action-label">Review</span>
                <div className="course-action-group">
                  <button className="dialog-action" onClick={() => setReviewing(course.path)}>
                    Review concepts
                  </button>
                  <button className="dialog-action" onClick={() => setReviewingItems(course.path)}>
                    Review items
                  </button>
                </div>
                <span className="course-action-label">Material</span>
                <div className="course-action-group">
                  <button
                    className="dialog-action"
                    onClick={() => void importAndPlan(course.path)}
                    disabled={!course.ai || processing !== null}
                    title={course.ai ? 'Import a lecture PDF, then draft, check and extract concepts' : 'Turn on AI for this course to process lectures'}
                  >
                    Import and process
                  </button>
                  <button
                    className="dialog-action"
                    onClick={() => void importPastExam(course.path)}
                    disabled={!course.ai}
                    title={course.ai ? 'Import an old exam (PDF or PNG screenshots) as exam question drafts' : 'Turn on AI for this course to import exams'}
                  >
                    Import past exam
                  </button>
                  <button className="dialog-action" onClick={() => void buildGlossary(course.path)}>
                    Glossary
                  </button>
                  <button className="dialog-action" onClick={() => void exportAnki(course)} title="Save this course's approved flashcards as an Anki import file">
                    Export to Anki
                  </button>
                </div>
              </div>
              {course.lectures.length === 0 && (
                <p className="template-empty-hint">No lectures yet. Import a lecture PDF to start.</p>
              )}
              {course.lectures.map((lecture) => (
                <div key={lecture.path} className="course-lecture-row">
                  <button className="course-lecture" onClick={() => openLecture(lecture.path)}>
                    {lecture.number} · {lecture.title}
                  </button>
                  <button
                    className="settings-panel-close"
                    onClick={() => void attach(lecture.path)}
                    aria-label={`Attach files to ${lecture.title}`}
                    title="Attach files"
                  >
                    <Paperclip size={14} />
                  </button>
                  <button
                    className="settings-panel-close"
                    onClick={() => void planLecture(lecture)}
                    disabled={!course.ai || processing !== null}
                    aria-label={`Process ${lecture.title}`}
                    title={course.ai ? 'Process lecture: draft, check, extract concepts' : 'Turn on AI for this course to process lectures'}
                  >
                    <Play size={14} />
                  </button>
                  <button
                    className="settings-panel-close"
                    onClick={() => void extractConcepts(lecture, course.path)}
                    aria-label={`Extract concepts from ${lecture.title}`}
                    title="Extract concepts (approved notes only)"
                  >
                    <Sparkles size={14} />
                  </button>
                  <select
                    className="course-generate"
                    aria-label={`Generate for ${lecture.title}`}
                    title={course.ai ? 'Draft study items from the approved lecture notes' : 'Turn on AI for this course to generate study items'}
                    value=""
                    disabled={!course.ai || generating}
                    onChange={(e) => void generate(lecture, e.target.value as StudyKind)}
                  >
                    <option value="" disabled>
                      Generate…
                    </option>
                    {Object.entries(STUDY_KINDS).map(([kind, { menu }]) => (
                      <option key={kind} value={kind}>
                        {menu}
                      </option>
                    ))}
                  </select>
                  {confirming?.path === lecture.path && (
                    <p className="template-empty-hint course-confirm" role="status">
                      {confirming.imported && 'Importing the PDF (0), '}
                      {confirming.plan.steps.map((s) => `${STEP_NAMES[s.step]} (${s.runs})`).join(', ')}:{' '}
                      {confirming.plan.runs} model run{confirming.plan.runs === 1 ? '' : 's'}. Nothing is approved.{' '}
                      <button className="dialog-action-primary" onClick={() => void processLecture(lecture.path, course.path)}>
                        Start
                      </button>{' '}
                      <button className="dialog-action" onClick={() => setConfirming(null)}>
                        Not now
                      </button>
                    </p>
                  )}
                  {processing === lecture.path && (
                    <p className="template-empty-hint">
                      <button className="dialog-action" onClick={() => void api.course.cancelProcessLecture(lecture.path)}>
                        Cancel
                      </button>
                    </p>
                  )}
                  {lecture.materials.length > 0 && (
                    <ul className="course-materials" aria-label={`Materials of ${lecture.title}`}>
                      {lecture.materials.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          ))}
          {courses && (
            <button className="dialog-action course-new" onClick={() => void newCourse()}>
              New course
            </button>
          )}
        </div>
        {reviewing && <ConceptReview coursePath={reviewing} onClose={() => setReviewing(null)} />}
        {practising && <RecallRunner coursePath={practising} onClose={() => setPractising(null)} />}
        {examining && (
          <ExamRunner
            coursePath={examining.path}
            lectures={[...examining.lectures.map((l) => l.path.replace(/^.*[\\/]/, '').replace(/\.md$/, '')), ...pastExams]}
            onClose={() => setExamining(null)}
          />
        )}
        {mastery && <MasteryView coursePath={mastery} onClose={() => setMastery(null)} />}
        {reviewingItems && <ItemReview coursePath={reviewingItems} onClose={() => setReviewingItems(null)} />}
      </DialogContent>
    </Dialog>
  )
}
