import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { Critique, PracticeQuestion } from '../types'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface RecallRunnerProps {
  coursePath: string
  onClose: () => void
}

const GRADES: { label: string; score: number }[] = [
  { label: 'Missed it', score: 0 },
  { label: 'Partly', score: 0.5 },
  { label: 'Got it', score: 1 },
]

export function RecallRunner({ coursePath, onClose }: RecallRunnerProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const [questions, setQuestions] = useState<PracticeQuestion[] | null>(null)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [hintsShown, setHintsShown] = useState(0)
  const [critique, setCritique] = useState<Critique | null>(null)
  const [followUp, setFollowUp] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    api.course
      .practiceQuestions(workspace, coursePath)
      .then(setQuestions)
      .catch((err) => setError(failure('load the questions', err)))
  }, [workspace, coursePath])

  const question = questions?.[index]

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

  function next() {
    setIndex((i) => i + 1)
    setAnswer('')
    setRevealed(false)
    setHintsShown(0)
    setCritique(null)
    setFollowUp(null)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Practise</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close practice" title="Close practice">
            <X size={16} />
          </button>
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {questions?.length === 0 && <p className="template-empty-hint">No approved recall or exercise questions yet.</p>}
          {questions && questions.length > 0 && !question && (
            <p className="template-empty-hint">All {questions.length} questions done.</p>
          )}
          {workspace && question && (
            <section className="draft-section" aria-label={`Question ${index + 1}`}>
              <span className="course-counts">
                {index + 1} of {questions.length} · {question.concepts.join(', ')}
              </span>
              <pre className="draft-text draft-item-text">{question.prompt}</pre>
              {followUp && (
                <p className="template-empty-hint">
                  Follow-up: {followUp}
                </p>
              )}
              {question.hints.slice(0, hintsShown).map((hint, i) => (
                <p key={i} className="template-empty-hint">
                  {hint}
                </p>
              ))}
              <textarea
                className="draft-text draft-item-text"
                aria-label="Your answer"
                rows={5}
                value={answer}
                readOnly={revealed}
                onChange={(e) => setAnswer(e.target.value)}
              />
              {critique && <pre className="draft-text draft-item-text" aria-label="Critique">{critique.feedback}</pre>}
              {revealed ? (
                <>
                  <pre className="draft-text draft-item-text" aria-label="Solution">{question.solution}</pre>
                  <div className="draft-section-head">
                    {GRADES.map((g) => (
                      <button
                        key={g.label}
                        className="trash-action"
                        disabled={busy}
                        onClick={() =>
                          void run('log the grade', async () => {
                            await api.course.gradeAnswer(workspace, coursePath, question.item, question.id, answer, g.score, hintsShown)
                            next()
                          })
                        }
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="draft-section-head">
                  <button
                    className="trash-action"
                    disabled={busy || !answer.trim()}
                    onClick={() =>
                      void run('critique the answer', async () => {
                        const c = await api.course.critiqueAnswer(workspace, coursePath, question.item, question.id, answer)
                        setCritique(c)
                        setFollowUp(c.advice < 1 ? c.followUp : null)
                      })
                    }
                  >
                    Check with AI
                  </button>
                  {hintsShown < question.hints.length && (
                    <button className="trash-action" disabled={busy} onClick={() => setHintsShown(hintsShown + 1)}>
                      Show hint ({hintsShown + 1} of {question.hints.length})
                    </button>
                  )}
                  <button className="trash-action" disabled={busy} onClick={() => setRevealed(true)}>
                    Reveal answer
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
