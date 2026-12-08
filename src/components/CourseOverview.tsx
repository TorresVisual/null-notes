import { useEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { confirm, open, save } from '@tauri-apps/plugin-dialog'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type {
  ConceptMastery,
  CourseOverview as CourseSummary,
  LecturePlan,
  LectureStatus,
  StudyKind,
} from '../types'
import type { NextStep } from '../lib/lectureStep'
import { promptText } from '../store/promptDialog'
import { refreshTree } from '../hooks/useWorkspace'
import { ConceptReview } from './ConceptReview'
import { MasteryView } from './MasteryView'
import { ItemReview } from './ItemReview'
import { RecallRunner } from './RecallRunner'
import { ExamRunner } from './ExamRunner'
import { LessonResult } from './LessonResult'
import { writeToClipboard } from '../lib/clipboard'
import { useImportLecture } from '../hooks/useImportLecture'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { LectureTable, STUDY_KINDS } from './LectureTable'
import { MasteryMeter } from './MasteryMeter'
import { LectureRunPanel } from './LectureRunPanel'
import { STEP_NAMES, useLectureRunStore } from '../store/lectureRun'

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
  const [pasting, setPasting] = useState<{ path: string; title: string } | null>(null)

  const importLecture = useImportLecture()
  const [confirming, setConfirming] = useState<{ path: string; plan: LecturePlan; imported: boolean } | null>(null)
  const run = useLectureRunStore((s) => s.run)
  const startRun = useLectureRunStore((s) => s.start)
  const processing = run && run.endedAt === null ? run.path : null
  const mounted = useRef(true)
  const [generating, setGenerating] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [statuses, setStatuses] = useState<LectureStatus[]>([])
  const [concepts, setConcepts] = useState<ConceptMastery[]>([])
  const course = courses?.find((c) => c.path === selected) ?? courses?.[0]
  const coursePath = course?.path
  // Anything opened from here can change where a lecture stands.
  const busy = Boolean(reviewing || reviewingItems || practising || examining || mastery || generating)

  useEffect(() => {
    mounted.current = true
    return () => void (mounted.current = false)
  }, [])

  useEffect(() => {
    if (!workspace) return
    api.course.list(workspace).then(setCourses, (err) => setError(failure('load the courses', err)))
  }, [workspace])

  useEffect(() => {
    setStatuses([])
    setConcepts([])
  }, [coursePath])

  useEffect(() => {
    if (!workspace || !coursePath || busy) return
    let stale = false
    api.course.status(workspace, coursePath).then(
      (next) => !stale && setStatuses(next),
      (err) => !stale && setError(failure('load the lecture status', err)),
    )
    api.course.courseMastery(workspace, coursePath).then(
      (next) => !stale && setConcepts(next),
      () => !stale && setConcepts([]),
    )
    return () => void (stale = true)
  }, [workspace, coursePath, busy, processing, courses])

  async function newCourse() {
    if (!workspace) return
    const name = await promptText('Course name:')
    if (!name) return
    const language = await promptText('Language of the lectures (de, en or auto):', 'auto')
    if (!language) return
    setError(null)
    try {
      const created = await api.course.create(workspace, workspace, name, language === 'auto' ? undefined : language)
      await refreshTree()
      setSelected(created)
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('create the course', err))
    }
  }

  async function markWorkspace() {
    if (!workspace) return
    setError(null)
    try {
      await api.course.markWorkspace(workspace)
      await refreshTree()
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('make this workspace a course', err))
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
      setStatus(`${written} ${item} draft${written === 1 ? '' : 's'} written${kept ? `, ${kept} kept as they were` : ''}. Review them under Study items.`)
    } catch (err) {
      setStatus(null)
      setError(failure(`generate ${item}s`, err))
    } finally {
      setGenerating(false)
    }
  }

  async function copyLesson(lecture: { path: string; title: string }) {
    if (!workspace) return
    setError(null)
    setStatus(null)
    try {
      await writeToClipboard(await api.course.lessonPrompt(workspace, lecture.path))
      setStatus(`Lesson prompt for ${lecture.title} copied. Paste it into your chat, then bring the result back with Paste lesson result.`)
    } catch (err) {
      setError(failure('copy the lesson prompt', err))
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
      setStatus(`${report.written} exam question draft${report.written === 1 ? '' : 's'} written${report.kept ? `, ${report.kept} kept as they were` : ''}. Review them under Study items.`)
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
    setStatus(null)
    setError(null)
    const outcome = await startRun(workspace, path)
    // Closed meanwhile: opening or closing anything now would act on whatever replaced this view.
    if (!outcome || !mounted.current) return
    if (outcome.concepts) setReviewing(coursePath)
    else if (outcome.stop === 'cancelled' && outcome.notesPath) openLecture(outcome.notesPath)
  }

  function openLecture(path: string) {
    openTab(path)
    onClose()
  }

  function takeStep(lecture: { path: string }, step: NextStep, coursePath: string) {
    if (step === 'process') void planLecture(lecture)
    else if (step === 'reviewNotes') openLecture(notesOf(lecture.path))
    else if (step === 'reviewConcepts') setReviewing(coursePath)
    else setReviewingItems(coursePath)
  }

  const closeButton = (
    <button className="settings-panel-close" onClick={onClose} aria-label="Close courses" title="Close courses">
      <X size={16} />
    </button>
  )

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel course-overview" showCloseButton={false}>
        <nav className="course-nav" aria-label="Courses">
          <DialogTitle asChild>
            <h2>Courses</h2>
          </DialogTitle>
          {courses?.map((c) => (
            <button
              key={c.path}
              className="course-name"
              aria-current={c.path === coursePath ? 'true' : undefined}
              onClick={() => {
                setSelected(c.path)
                setStatus(null)
                setError(null)
              }}
            >
              {c.name}
            </button>
          ))}
          {courses && !courses.some((c) => c.path === workspace) && (
            <button className="course-new" onClick={() => void (courses.length ? newCourse() : markWorkspace())}>
              <Plus size={14} />
              {courses.length ? 'New course' : 'Make this workspace a course'}
            </button>
          )}
        </nav>

        {!course && (
          <div className="course-section">
            <header className="course-head">
              <span className="course-title" />
              {closeButton}
            </header>
            {error && <p className="course-message" role="alert">{error}</p>}
            {courses?.length === 0 && <p className="course-message">No courses yet.</p>}
          </div>
        )}

        {course && (
          <section className="course-section">
            <header className="course-head">
              <h3 className="course-title">{course.name}</h3>
              <button className="dialog-action" onClick={() => void openExam(course)}>
                Mock exam
              </button>
              <button className="dialog-action-primary" onClick={() => setPractising(course.path)}>
                Practise
              </button>
              {closeButton}
            </header>
            {concepts.length > 0 && <MasteryMeter concepts={concepts} />}
            {error && <p className="course-message" role="alert">{error}</p>}
            {status && <p className="course-message" role="status">{status}</p>}
            {run && <LectureRunPanel run={run} />}
            <div className="course-body">
              <div className="course-lectures">
                <div className="course-lectures-head">
                  <span>
                    {course.lectures.length} lecture{course.lectures.length === 1 ? '' : 's'}
                  </span>
                  <button
                    className="course-link"
                    onClick={() => void importAndPlan(course.path)}
                    disabled={!course.ai || processing !== null}
                    title={course.ai ? 'Import a lecture PDF, then draft, check and extract concepts' : 'Turn on AI for this course to process lectures'}
                  >
                    <Plus size={14} />
                    Import lecture
                  </button>
                </div>
                {course.lectures.length === 0 ? (
                  <p className="course-message">No lectures yet.</p>
                ) : (
                  <LectureTable
                    lectures={course.lectures}
                    statuses={statuses}
                    ai={course.ai}
                    processing={processing !== null}
                    generating={generating}
                    onOpen={(lecture) => openLecture(lecture.path)}
                    onStep={(lecture, step) => takeStep(lecture, step, course.path)}
                    onAttach={(lecture) => void attach(lecture.path)}
                    onCopyLesson={(lecture) => void copyLesson(lecture)}
                    onPasteLesson={setPasting}
                    onExtract={(lecture) => void extractConcepts(lecture, course.path)}
                    onProcess={(lecture) => void planLecture(lecture)}
                    onGenerate={(lecture, kind) => void generate(lecture, kind)}
                    below={(lecture) =>
                      confirming?.path === lecture.path ? (
                        <p className="course-confirm" role="status">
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
                      ) : null
                    }
                  />
                )}
              </div>
              <aside className="course-side">
                <h4>Progress</h4>
                <button onClick={() => setMastery(course.path)}>Mastery</button>
                <h4>Review</h4>
                <button onClick={() => setReviewing(course.path)}>Concepts</button>
                <button onClick={() => setReviewingItems(course.path)}>Study items</button>
                <h4>Course files</h4>
                <button onClick={() => void buildGlossary(course.path)}>Glossary</button>
                <button
                  onClick={() => void importPastExam(course.path)}
                  disabled={!course.ai}
                  title={course.ai ? 'Import an old exam (PDF or PNG screenshots) as exam question drafts' : 'Turn on AI for this course to import exams'}
                >
                  Import past exam
                </button>
                <button onClick={() => void exportAnki(course)} title="Save this course's approved flashcards as an Anki import file">
                  Export to Anki
                </button>
                <label className="course-ai">
                  <input type="checkbox" checked={course.ai} onChange={(e) => void setAi(course.path, e.target.checked)} />
                  AI for this course
                </label>
              </aside>
            </div>
          </section>
        )}
        {reviewing && <ConceptReview coursePath={reviewing} onClose={() => setReviewing(null)} />}
        {practising && <RecallRunner coursePath={practising} onClose={() => setPractising(null)} />}
        {examining && (
          <ExamRunner
            coursePath={examining.path}
            lectures={[...examining.lectures.map((l) => l.path.replace(/^.*[\\/]/, '').replace(/\.md$/, '')), ...pastExams]}
            onClose={() => setExamining(null)}
          />
        )}
        {pasting && (
          <LessonResult
            lecture={pasting}
            onClose={() => setPasting(null)}
            onRecorded={() => {
              setStatus(`Lesson on ${pasting.title} recorded.`)
              setPasting(null)
            }}
          />
        )}
        {mastery && <MasteryView coursePath={mastery} onClose={() => setMastery(null)} />}
        {reviewingItems && <ItemReview coursePath={reviewingItems} onClose={() => setReviewingItems(null)} />}
      </DialogContent>
    </Dialog>
  )
}
