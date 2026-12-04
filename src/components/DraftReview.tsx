import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { anchorText, propertyOf, rejectSection, splitDraft } from '../lib/draftSections'
import type { DraftSection } from '../lib/draftSections'
import { resolveWikiLink } from '../lib/wikiLinkResolve'
import { useNote } from '../hooks/useNote'
import { useNotesStore } from '../store/notes'
import { useWorkspaceStore } from '../store/workspace'
import { EmbedBody } from '../editor/extensions/NoteEmbedView'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface DraftReviewProps {
  path: string
  onClose: () => void
}

type View = 'slides' | 'versions'

export function DraftReview({ path, onClose }: DraftReviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const notes = useNotesStore((s) => s.notes)
  const note = useNote(path)
  const [view, setView] = useState<View>('slides')
  const [base, setBase] = useState<string | null>(null)
  const [slides, setSlides] = useState<string | null>(null)
  const [approved, setApproved] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const slidesPath = (() => {
    const name = propertyOf(note.content, 'slides')
    return name ? resolveWikiLink(name, notes)?.path : undefined
  })()

  // The version before the latest generation, fixed once when the review opens:
  // rejecting adds a version, and comparing against that one would make a second
  // reject a no-op.
  useEffect(() => {
    if (!workspace || note.isLoading) return
    api.course.draftVersions(workspace, path).then((versions) => setBase(versions.at(-2) ?? null), (err) => setError(failure('load the earlier versions', err)))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened draft, not per edit
  }, [workspace, path, note.isLoading])

  useEffect(() => {
    if (!workspace || !slidesPath) return
    api.notes.open(workspace, slidesPath).then(setSlides, (err) => setError(failure('open the slides', err)))
  }, [workspace, slidesPath])

  const { sections } = splitDraft(note.content)
  const allApproved = sections.every((s) => approved.includes(s.id))

  function approve(section: DraftSection) {
    const id = section.id
    setApproved((now) => (now.includes(id) ? now.filter((a) => a !== id) : [...now, id]))
  }

  async function reject(section: DraftSection) {
    if (!workspace) return
    try {
      const versions = await api.course.draftVersions(workspace, path)
      if (versions.at(-1) !== note.content) {
        await api.course.recordDraftVersion(workspace, path, note.content)
      }
      note.save(rejectSection(note.content, base, section.ids[0] ?? section.id))
    } catch (err) {
      setError(failure('reject the section', err))
    }
  }

  async function approveNote() {
    if (!workspace) return
    try {
      await note.flush()
      await api.course.approveDraft(workspace, path)
      onClose()
    } catch (err) {
      setError(failure('approve the note', err))
    }
  }

  function reference(section: DraftSection): string {
    if (view === 'versions') {
      return splitDraft(base ?? '').sections.find((s) => s.id === section.id)?.text ?? ''
    }
    return section.ids
      .map((id) => anchorText(slides ?? '', id))
      .filter(Boolean)
      .join('\n\n')
  }

  const emptyReference =
    view === 'versions' ? 'This section is new in this version.' : slides === null ? 'The slides were not found.' : 'No text on these slides.'

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Review draft</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close review" title="Close review">
            <X size={16} />
          </button>
        </div>
        <div className="draft-tabs" role="tablist">
          <button role="tab" aria-selected={view === 'slides'} onClick={() => setView('slides')}>
            Slides
          </button>
          {base !== null && (
            <button role="tab" aria-selected={view === 'versions'} onClick={() => setView('versions')}>
              Previous version
            </button>
          )}
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {sections.length === 0 && !note.isLoading && (
            <p className="template-empty-hint">This draft has no slide-anchored sections to review.</p>
          )}
          {sections.map((section) => {
            const id = section.id
            const done = approved.includes(id)
            const source = reference(section)
            return (
              <section key={id} className="draft-section" aria-label={`Section ${section.ids.join(', ')}`}>
                <div className="draft-section-head">
                  <span className="course-counts">{section.ids.join(' · ')}</span>
                  <button className="trash-action" onClick={() => approve(section)} aria-pressed={done}>
                    {done ? 'Approved' : 'Approve'}
                  </button>
                  <button className="trash-action danger" onClick={() => void reject(section)}>
                    Reject
                  </button>
                </div>
                <div className="draft-columns">
                  <div className="draft-reference">
                    {source ? <EmbedBody key={source} markdown={source} path={path} /> : <p className="template-empty-hint">{emptyReference}</p>}
                  </div>
                  <div className="draft-text">
                    <EmbedBody key={section.text} markdown={section.text} path={path} />
                  </div>
                </div>
              </section>
            )
          })}
        </div>
        <div className="settings-panel-footer draft-footer">
          <span className="course-counts">
            {approved.length} of {sections.length} sections approved
          </span>
          <button className="trash-action" disabled={!allApproved} onClick={() => void approveNote()}>
            Approve note
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
