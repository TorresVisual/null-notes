import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { ConceptDraft } from '../types'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface ConceptReviewProps {
  coursePath: string
  onClose: () => void
}

const KIND_TEXT: Record<string, string> = {
  invented: 'name appears nowhere in the lecture note',
  slide: 'slide not cited in the lecture note',
  lecture: 'lecture note not found',
}

export function ConceptReview({ coursePath, onClose }: ConceptReviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const [drafts, setDrafts] = useState<ConceptDraft[] | null>(null)
  const [overridden, setOverridden] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!workspace) return
    try {
      setDrafts(await api.course.conceptDrafts(workspace, coursePath))
    } catch (err) {
      setError(failure('load the concept drafts', err))
    }
  }, [workspace, coursePath])

  useEffect(() => {
    void load()
  }, [load])

  function override(key: string) {
    setOverridden((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]))
  }

  async function decide(draft: ConceptDraft, approve: boolean) {
    if (!workspace) return
    try {
      if (approve) {
        const keys = draft.flags.map((f) => f.key).filter((k) => overridden.includes(k))
        await api.course.approveConcept(workspace, coursePath, draft.path, keys)
      } else {
        await api.course.rejectConcept(workspace, coursePath, draft.path)
      }
      setError(null)
      await load()
    } catch (err) {
      setError(failure(approve ? 'approve the concept' : 'reject the concept', err))
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Review concepts</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close review" title="Close review">
            <X size={16} />
          </button>
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {drafts?.length === 0 && <p className="template-empty-hint">No concept drafts to review.</p>}
          {drafts?.map((draft) => {
            const open = draft.flags.filter((f) => !overridden.includes(f.key))
            return (
              <section key={draft.path} className="draft-section" aria-label={`Concept ${draft.name}`}>
                <div className="draft-section-head">
                  <span className="course-counts">{draft.name}</span>
                  <button className="trash-action" disabled={open.length > 0} onClick={() => void decide(draft, true)}>
                    Approve
                  </button>
                  <button className="trash-action danger" onClick={() => void decide(draft, false)}>
                    Reject
                  </button>
                </div>
                {draft.flags.length > 0 && (
                  <ul className="draft-flags">
                    {draft.flags.map((flag) => {
                      const done = overridden.includes(flag.key)
                      return (
                        <li key={flag.key} className={done ? 'draft-flag is-overridden' : 'draft-flag'}>
                          <span className="draft-flag-text">
                            Check · {KIND_TEXT[flag.kind] ?? flag.kind}: {flag.text}
                          </span>
                          <button className="trash-action" aria-pressed={done} onClick={() => override(flag.key)}>
                            {done ? 'Overridden' : 'Override'}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <p className="draft-text">{draft.definition}</p>
              </section>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
