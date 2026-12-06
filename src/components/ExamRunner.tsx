import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { Critique, ExamSitting } from '../types'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface ExamRunnerProps {
  coursePath: string
  lectures: string[]
  onClose: () => void
}

const GRADES: { label: string; score: number }[] = [
  { label: 'Missed it', score: 0 },
  { label: 'Partly', score: 0.5 },
  { label: 'Got it', score: 1 },
]

function clock(seconds: number) {
  const s = Math.max(0, seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function ExamRunner({ coursePath, lectures, onClose }: ExamRunnerProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const [names, setNames] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sitting, setSitting] = useState<ExamSitting | null>(null)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [left, setLeft] = useState(0)
  const [submitted, setSubmitted] = useState(false)
  const [graded, setGraded] = useState<Record<number, number>>({})
  const [critiques, setCritiques] = useState<Record<number, Critique>>({})
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [minutes, setMinutes] = useState(60)
  const [counts, setCounts] = useState({ recall: 5, exercise: 2 })
  const [points, setPoints] = useState(5)
  const endsAt = useRef(0)

  useEffect(() => {
    if (!workspace) return
    api.course.listExamSpecs(workspace, coursePath).then(setNames, (err) => setError(failure('load the exams', err)))
  }, [workspace, coursePath])

  useEffect(() => {
    if (!sitting || submitted) return
    const tick = setInterval(() => {
      const remaining = Math.round((endsAt.current - Date.now()) / 1000)
      setLeft(remaining)
      if (remaining <= 0) setSubmitted(true)
    }, 500)
    return () => clearInterval(tick)
  }, [sitting, submitted])

  async function run(what: string, action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setError(null)
    } catch (err) {
      setError(failure(what, err))
    } finally {
      setBusy(false)
    }
  }

  async function start(exam: string) {
    if (!workspace) return
    await run('start the exam', async () => {
      const s = await api.course.examSitting(workspace, coursePath, exam)
      endsAt.current = Date.now() + s.minutes * 60_000
      setLeft(s.minutes * 60)
      setSitting(s)
    })
  }

  async function create() {
    if (!workspace) return
    await run('save the exam', async () => {
      const sections = (['recall', 'exercise'] as const)
        .filter((kind) => counts[kind] > 0)
        .map((kind) => ({ kind, count: counts[kind], points }))
      await api.course.saveExamSpec(workspace, coursePath, name.trim(), { lectures: picked, minutes, difficulty: null, sections })
      setNames(await api.course.listExamSpecs(workspace, coursePath))
      const s = await api.course.examSitting(workspace, coursePath, name.trim())
      endsAt.current = Date.now() + s.minutes * 60_000
      setLeft(s.minutes * 60)
      setSitting(s)
    })
  }

  const total = sitting?.questions.length ?? 0
  const perQuestion = (sitting?.points ?? 0) / Math.max(total, 1)
  const earned = Object.values(graded).reduce((a, b) => a + b, 0) * perQuestion

  return (
    <Dialog open onOpenChange={(open) => !open && (!sitting || submitted) && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>{sitting ? `Exam · ${submitted ? 'review' : clock(left)}` : 'Mock exam'}</h2>
          </DialogTitle>
          {(!sitting || submitted) && (
            <button className="settings-panel-close" onClick={onClose} aria-label="Close exam" title="Close exam">
              <X size={16} />
            </button>
          )}
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {!sitting && (
            <>
              {names.length === 0 && <p className="template-empty-hint">No exams yet. Build one below.</p>}
              {names.map((n) => (
                <div key={n} className="draft-section-head">
                  <span>{n}</span>
                  <button className="trash-action" disabled={busy} onClick={() => void start(n)}>
                    Start {n}
                  </button>
                </div>
              ))}
              <section className="draft-section" aria-label="New exam">
                <input aria-label="Exam name" placeholder="Exam name" value={name} onChange={(e) => setName(e.target.value)} />
                {lectures.map((l) => (
                  <label key={l} className="course-counts">
                    <input
                      type="checkbox"
                      checked={picked.includes(l)}
                      onChange={(e) => setPicked(e.target.checked ? [...picked, l] : picked.filter((p) => p !== l))}
                    />{' '}
                    {l}
                  </label>
                ))}
                <label className="course-counts">
                  Minutes <input type="number" min={1} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
                </label>
                <label className="course-counts">
                  Recall questions{' '}
                  <input type="number" min={0} value={counts.recall} onChange={(e) => setCounts({ ...counts, recall: Number(e.target.value) })} />
                </label>
                <label className="course-counts">
                  Exercises{' '}
                  <input type="number" min={0} value={counts.exercise} onChange={(e) => setCounts({ ...counts, exercise: Number(e.target.value) })} />
                </label>
                <label className="course-counts">
                  Points each <input type="number" min={1} value={points} onChange={(e) => setPoints(Number(e.target.value))} />
                </label>
                <button className="trash-action" disabled={busy || !name.trim() || picked.length === 0} onClick={() => void create()}>
                  Build and start
                </button>
              </section>
            </>
          )}
          {sitting?.questions.map((q, i) => (
            <section key={`${q.item}#${q.id}`} className="draft-section" aria-label={`Question ${i + 1}`}>
              <span className="course-counts">
                {i + 1} of {total}
              </span>
              <pre className="draft-text draft-item-text">{q.prompt}</pre>
              <textarea
                className="draft-text draft-item-text"
                aria-label={`Answer ${i + 1}`}
                rows={5}
                value={answers[i] ?? ''}
                readOnly={submitted}
                onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
              />
              {submitted && workspace && (
                <>
                  <p className="course-counts" role="status" aria-label={`Result ${i + 1}`}>
                    {graded[i] === undefined ? 'Not graded yet' : `${GRADES.find((g) => g.score === graded[i])?.label} · ${graded[i] * perQuestion} of ${perQuestion} points`}
                  </p>
                  <pre className="draft-text draft-item-text" aria-label={`Solution ${i + 1}`}>{q.solution}</pre>
                  {critiques[i] && (
                    <>
                      <span className="course-counts">AI advice, not graded</span>
                      <pre className="draft-text draft-item-text" aria-label={`Critique ${i + 1}`}>{critiques[i].feedback}</pre>
                    </>
                  )}
                  <div className="draft-section-head">
                    <button
                      className="trash-action"
                      disabled={busy || !(answers[i] ?? '').trim()}
                      onClick={() =>
                        void run('critique the answer', async () => {
                          const c = await api.course.critiqueAnswer(workspace, coursePath, q.item, q.id, answers[i] ?? '')
                          setCritiques({ ...critiques, [i]: c })
                        })
                      }
                    >
                      Check with AI
                    </button>
                    {GRADES.map((g) => (
                      <button
                        key={g.label}
                        className="trash-action"
                        disabled={busy || i in graded}
                        aria-pressed={graded[i] === g.score}
                        onClick={() =>
                          void run('log the grade', async () => {
                            await api.course.gradeExamAnswer(workspace, coursePath, q.item, q.id, answers[i] ?? '', g.score)
                            setGraded({ ...graded, [i]: g.score })
                          })
                        }
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          ))}
          {sitting && !submitted && (
            <button className="trash-action" onClick={() => setSubmitted(true)}>
              Submit
            </button>
          )}
          {sitting && submitted && (
            <p className="template-empty-hint" role="status">
              Graded {Object.keys(graded).length} of {total} · {earned} of {sitting.points} points
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
