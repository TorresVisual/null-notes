import { useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { LessonParsed, LessonStatus } from '../types'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface LessonResultProps {
  lecture: { path: string; title: string }
  onClose: () => void
  onRecorded: () => void
}

export function LessonResult({ lecture, onClose, onRecorded }: LessonResultProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<LessonParsed | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(what: string, action: (workspace: string) => Promise<void>) {
    if (!workspace) return
    setBusy(true)
    setError(null)
    try {
      await action(workspace)
    } catch (err) {
      setError(failure(what, err))
    } finally {
      setBusy(false)
    }
  }

  function setStatus(concept: string, status: LessonStatus) {
    setParsed((p) => p && { ...p, entries: p.entries.map((e) => (e.concept === concept ? { ...e, status } : e)) })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Lesson result: {lecture.title}</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close lesson result" title="Close lesson result">
            <X size={16} />
          </button>
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          <section className="draft-section">
            <textarea
              className="draft-text draft-item-text"
              aria-label="Lesson result"
              placeholder="Paste the lines the chat ended with"
              rows={6}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setParsed(null)
              }}
            />
            <div className="draft-section-head">
              <button
                className="dialog-action"
                disabled={busy || !text.trim()}
                onClick={() =>
                  void run('read the result', async (ws) => setParsed(await api.course.readLessonResult(ws, lecture.path, text)))
                }
              >
                Read
              </button>
            </div>
          </section>
          {parsed && (
            <section className="draft-section" aria-label="What will be recorded">
              {parsed.entries.map((entry) => (
                <label key={entry.concept} className="draft-section-head">
                  <span>
                    {entry.concept}
                    {entry.wrong && <span className="course-counts"> {entry.wrong}</span>}
                  </span>
                  <select
                    aria-label={entry.concept}
                    value={entry.status}
                    onChange={(e) => setStatus(entry.concept, e.target.value as LessonStatus)}
                  >
                    <option value="known">Known</option>
                    <option value="shaky">Shaky</option>
                    <option value="new">New (not recorded)</option>
                  </select>
                </label>
              ))}
              {parsed.rejected.length > 0 && (
                <>
                  <p className="template-empty-hint">Not recorded, no concept of this lecture with a status:</p>
                  {parsed.rejected.map((line, i) => (
                    <pre key={i} className="draft-text draft-item-text">{line}</pre>
                  ))}
                </>
              )}
              <div className="draft-section-head">
                <button
                  className="dialog-action-primary"
                  disabled={busy || parsed.entries.length === 0}
                  onClick={() =>
                    void run('record the lesson', async (ws) => {
                      await api.course.recordLesson(ws, lecture.path, parsed.entries)
                      onRecorded()
                    })
                  }
                >
                  Record
                </button>
              </div>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
