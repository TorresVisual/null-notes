import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { ItemDraft } from '../types'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface ItemReviewProps {
  coursePath: string
  onClose: () => void
}

export function ItemReview({ coursePath, onClose }: ItemReviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const [drafts, setDrafts] = useState<ItemDraft[] | null>(null)
  const [editing, setEditing] = useState<{ path: string; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!workspace) return
    try {
      setDrafts(await api.course.itemDrafts(workspace, coursePath))
    } catch (err) {
      setError(failure('load the item drafts', err))
    }
  }, [workspace, coursePath])

  useEffect(() => {
    void load()
  }, [load])

  async function run(what: string, action: () => Promise<void>) {
    try {
      await action()
      setError(null)
      await load()
    } catch (err) {
      setError(failure(what, err))
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Review study items</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close review" title="Close review">
            <X size={16} />
          </button>
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {drafts?.length === 0 && <p className="template-empty-hint">No study items to review.</p>}
          {workspace && drafts?.map((draft) => {
            const draftEdit = editing?.path === draft.path ? editing : null
            return (
              <section key={draft.path} className="draft-section" aria-label={`Item ${draft.name}`}>
                <div className="draft-section-head">
                  <span className="course-counts">
                    {draft.name} · {draft.kind}
                    {draft.unverified && ' · unverified'}
                  </span>
                  {draftEdit ? (
                    <>
                      <button
                        className="trash-action"
                        onClick={() =>
                          void run('save the edit', async () => {
                            await api.course.editItem(workspace, coursePath, draft.path, draftEdit.text)
                            setEditing(null)
                          })
                        }
                      >
                        Save
                      </button>
                      <button className="trash-action" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="trash-action"
                        onClick={() => void run('approve the item', () => api.course.approveItem(workspace, coursePath, draft.path))}
                      >
                        Approve
                      </button>
                      <button className="trash-action" onClick={() => setEditing({ path: draft.path, text: draft.text })}>
                        Edit
                      </button>
                      <button
                        className="trash-action danger"
                        onClick={() => void run('reject the item', () => api.course.rejectItem(workspace, coursePath, draft.path))}
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
                {draftEdit ? (
                  <textarea
                    className="draft-text draft-item-text"
                    aria-label={`Edit ${draft.name}`}
                    rows={14}
                    value={draftEdit.text}
                    onChange={(e) => setEditing({ path: draft.path, text: e.target.value })}
                  />
                ) : (
                  <pre className="draft-text draft-item-text">{draft.text}</pre>
                )}
              </section>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
