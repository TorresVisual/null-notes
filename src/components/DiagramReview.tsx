import { useState } from 'react'
import { X } from 'lucide-react'
import { approveDiagram, findDiagramDrafts, withDiagramSource } from '../lib/diagramDrafts'
import type { DiagramDraft } from '../lib/diagramDrafts'
import { useNote } from '../hooks/useNote'
import { EmbedBody } from '../editor/extensions/NoteEmbedView'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface DiagramReviewProps {
  path: string
  onClose: () => void
}

interface PaneProps {
  draft: DiagramDraft
  path: string
  remaining: number
  onApprove: (source: string) => void
  onSave: (source: string) => void
}

function DraftPane({ draft, path, remaining, onApprove, onSave }: PaneProps) {
  const [source, setSource] = useState(draft.source)
  return (
    <>
      <div className="settings-panel-body draft-list">
        <div className="draft-columns">
          <div className="draft-reference" aria-label="Original">
            <EmbedBody markdown={`![](${draft.image})`} path={path} />
          </div>
          <div className="draft-text" aria-label="Redrawn diagram">
            <EmbedBody key={source} markdown={`\`\`\`mermaid\n${source}\n\`\`\`\n`} path={path} />
          </div>
        </div>
        <textarea className="mermaid-block-editor" aria-label="Diagram source" spellCheck={false} value={source} onChange={(e) => setSource(e.target.value)} />
      </div>
      <div className="settings-panel-footer draft-footer">
        <span className="course-counts">{remaining} draft diagram{remaining === 1 ? '' : 's'} to review</span>
        <button className="trash-action" disabled={source.trim() === draft.source} onClick={() => onSave(source)}>
          Save source
        </button>
        <button className="trash-action" onClick={() => onApprove(source)}>
          Approve diagram
        </button>
      </div>
    </>
  )
}

export function DiagramReview({ path, onClose }: DiagramReviewProps) {
  const note = useNote(path)
  const drafts = findDiagramDrafts(note.content)
  const draft = drafts[0]

  function approve(source: string) {
    if (!draft) return
    const text = withDiagramSource(note.content, draft, source)
    const next = findDiagramDrafts(text)[0]
    note.save(next ? approveDiagram(text, next) : text)
    if (drafts.length === 1) onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Review diagram</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close review" title="Close review">
            <X size={16} />
          </button>
        </div>
        {draft ? (
          <DraftPane
            key={draft.start + draft.image}
            draft={draft}
            path={path}
            remaining={drafts.length}
            onApprove={approve}
            onSave={(source) => note.save(withDiagramSource(note.content, draft, source))}
          />
        ) : (
          <div className="settings-panel-body">
            <p className="template-empty-hint">No draft diagrams in this note.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
