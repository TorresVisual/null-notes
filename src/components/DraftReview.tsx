import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { anchorText, blocksOf, cutBlock, cutSection, editSection, isCut, propertyOf, rejectSection, restoreSection, sectionBody, sourceMarker, splitDraft } from '../lib/draftSections'
import type { DraftSection } from '../lib/draftSections'
import type { DraftFlag } from '../types'
import { resolveWikiLink } from '../lib/wikiLinkResolve'
import { useNote } from '../hooks/useNote'
import { useNotesStore } from '../store/notes'
import { useDraftOverrides } from '../store/draftOverrides'
import { useWorkspaceStore } from '../store/workspace'
import { EmbedBody } from '../editor/extensions/NoteEmbedView'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { SlidePage } from './SlidePage'
import { DraftBlocks } from './DraftBlocks'

interface DraftReviewProps {
  path: string
  onClose: () => void
}

type View = 'slides' | 'versions'

const NONE: string[] = []

export function DraftReview({ path, onClose }: DraftReviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const notes = useNotesStore((s) => s.notes)
  const note = useNote(path)
  const [view, setView] = useState<View>('slides')
  const [base, setBase] = useState<string | null>(null)
  const [slides, setSlides] = useState<string | null>(null)
  const [approved, setApproved] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [checkFlags, setCheckFlags] = useState<DraftFlag[]>([])
  const [judgeFlags, setJudgeFlags] = useState<DraftFlag[]>([])
  const overridden = useDraftOverrides((s) => s.byPath[path] ?? NONE)
  const setOverridden = useDraftOverrides((s) => s.set)
  const [judging, setJudging] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  // The section text being typed. While set, nothing leaves the section or the
  // dialog, so it cannot be lost.
  const [typed, setTyped] = useState<string | null>(null)
  const editing = typed !== null
  const editedFrom = useRef('')
  const [cuts, setCuts] = useState<{ index: number; before: string; after: string }[]>([])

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

  useEffect(() => {
    if (!workspace || !slidesPath || note.isLoading) return
    let live = true
    note
      .flush()
      .then(() => api.course.draftFlags(workspace, path, slidesPath))
      .then((found) => live && setCheckFlags(found), (err) => setError(failure('check the draft against its slides', err)))
    return () => {
      live = false
    }
  }, [workspace, path, slidesPath, note.content, note.isLoading])

  const { sections } = splitDraft(note.content)
  // The AI check ran before a cut may have been made.
  const cutAnchors = sections.filter((s) => isCut(s.text)).flatMap((s) => s.ids)
  const flags = [...checkFlags, ...judgeFlags.filter((f) => !(f.kind === 'omission' && cutAnchors.includes(f.anchor)))]
  const open = flags.filter((f) => !overridden.includes(f.key))
  const isDone = (s: DraftSection) => approved.includes(s.id) || isCut(s.text)
  const allApproved = sections.every(isDone) && open.length === 0
  const unplaced = flags.filter((f) => !sections.some((s) => s.ids.includes(f.anchor)))

  const current = Math.max(0, Math.min(index, sections.length - 1))
  const section = sections[current]
  const slide = section && (picked && section.ids.includes(picked) ? picked : section.ids[0])
  const flagged = sections.findIndex((s) => open.some((f) => s.ids.includes(f.anchor)))

  function override(flag: DraftFlag) {
    setOverridden(path, overridden.includes(flag.key) ? overridden.filter((k) => k !== flag.key) : [...overridden, flag.key])
  }

  async function runJudge() {
    if (!workspace || !slidesPath) return
    setJudging(true)
    try {
      await note.flush()
      setJudgeFlags(await api.course.judgeDraft(workspace, path, slidesPath))
    } catch (err) {
      setError(failure('run the AI check', err))
    } finally {
      setJudging(false)
    }
  }

  function flagList(list: DraftFlag[]) {
    if (list.length === 0) return null
    return (
      <ul className="draft-flags">
        {list.map((flag) => {
          const done = overridden.includes(flag.key)
          return (
            <li key={`${flag.key}:${flag.text}`} className={done ? 'draft-flag is-overridden' : 'draft-flag'}>
              <span className="draft-flag-text">
                {flag.layer === 'judge' ? 'AI' : 'Check'} · {flag.anchor} · {flag.kind}
                {flag.severity ? ` (${flag.severity})` : ''}
                {flag.text ? `: ${flag.text}` : ''}
              </span>
              <button className="dialog-action" aria-pressed={done} onClick={() => override(flag)}>
                {done ? 'Overridden' : 'Override'}
              </button>
            </li>
          )
        })}
      </ul>
    )
  }

  function approve(section: DraftSection) {
    const id = section.id
    if (approved.includes(id)) {
      setApproved((now) => now.filter((a) => a !== id))
      return
    }
    setApproved((now) => [...now, id])
    advance(id)
  }

  function advance(from: string) {
    const waiting = (s: DraftSection) => s.id !== from && !isDone(s)
    const after = sections.findIndex((s, i) => i > current && waiting(s))
    const target = after >= 0 ? after : sections.findIndex(waiting)
    if (target >= 0) setIndex(target)
  }

  async function reject(section: DraftSection) {
    if (!workspace) return
    try {
      const versions = await api.course.draftVersions(workspace, path)
      if (versions.at(-1) !== note.content) {
        await api.course.recordDraftVersion(workspace, path, note.content)
      }
      note.save(rejectSection(note.content, base, section.ids[0] ?? section.id))
      // A reject can drop a section, which moves the positions undo relies on.
      setCuts([])
    } catch (err) {
      setError(failure('reject the section', err))
    }
  }

  async function saveCase(section: DraftSection) {
    if (!workspace || !slidesPath) return
    try {
      setSaved(await api.course.saveEvalCandidate(workspace, slidesPath, section.text))
    } catch (err) {
      setError(failure('save the test case', err))
    }
  }

  async function approveNote() {
    if (!workspace) return
    try {
      await note.flush()
      await api.course.approveDraft(workspace, path, slidesPath ?? null, overridden.filter((k) => flags.some((f) => f.key === k)))
      setOverridden(path, [])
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

  function referencePane(section: DraftSection) {
    const source = reference(section)
    const empty =
      view === 'versions' ? 'This section is new in this version.' : slides === null ? 'The slides were not found.' : 'No text on these slides.'
    const text = source ? (
      <div className="note-editor">
        <EmbedBody key={source} markdown={source} path={path} />
      </div>
    ) : (
      <p className="template-empty-hint">{empty}</p>
    )
    if (view === 'versions' || !workspace || !slidesPath || !slide) return text
    return <SlidePage key={slide} workspace={workspace} slidesPath={slidesPath} slide={slide} fallback={text} />
  }

  function cut(next: string) {
    const before = section?.text
    const after = splitDraft(next).sections[current]?.text
    if (before === undefined || after === undefined) return
    setCuts((now) => [...now, { index: current, before, after }])
    note.save(next)
  }

  const lastCut = [...cuts].reverse().find((c) => c.index === current)

  // Only onto the text the cut left, so a later edit is never overwritten.
  function undoCut() {
    if (!lastCut || section?.text !== lastCut.after) return
    setCuts((now) => now.filter((c) => c !== lastCut))
    note.save(restoreSection(note.content, current, lastCut.before))
  }

  function saveEdit() {
    if (typed === null) return
    if (sectionBody(note.content, current) !== editedFrom.current) {
      setError('This section changed while you were editing. Copy your text, cancel and edit again.')
      return
    }
    note.save(editSection(note.content, current, typed))
    setTyped(null)
  }

  function step(by: number) {
    if (editing) return
    setIndex(Math.max(0, Math.min(current + by, sections.length - 1)))
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !editing && onClose()}>
      <DialogContent
        className="settings-panel draft-review"
        showCloseButton={false}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') step(-1)
          if (e.key === 'ArrowRight') step(1)
        }}
      >
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Review draft</h2>
          </DialogTitle>
          <button className="settings-panel-close" disabled={editing} onClick={onClose} aria-label="Close review" title="Close review">
            <X size={16} />
          </button>
        </div>
        <div className="draft-toolbar">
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
          {section && (
            <div className="draft-pager">
              <button className="toolbar-button" aria-label="Previous section" title="Previous section (←)" disabled={editing || current === 0} onClick={() => step(-1)}>
                <ChevronLeft size={14} />
              </button>
              <span className="course-counts">
                Section {current + 1} of {sections.length}
              </span>
              <button className="toolbar-button" aria-label="Next section" title="Next section (→)" disabled={editing || current === sections.length - 1} onClick={() => step(1)}>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
        {saved && <p className="template-empty-hint" role="status">Saved a candidate test case to {saved}</p>}
        {error && <p className="template-empty-hint" role="alert">{error}</p>}
        {sections.length === 0 && !note.isLoading && (
          <p className="template-empty-hint">This draft has no slide-anchored sections to review.</p>
        )}
        {unplaced.length > 0 && (
          <section className="draft-unplaced" aria-label="Flags without a section">
            {flagList(unplaced)}
          </section>
        )}
        {section && (
          <section className="draft-columns" aria-label={`Section ${section.ids.join(', ')}`}>
            <div className="draft-column">
              <div className="draft-slides">
                {section.ids.map((id) => (
                  <button key={id} className="dialog-action" aria-pressed={view === 'slides' && id === slide} disabled={view === 'versions'} onClick={() => setPicked(id)}>
                    {id}
                  </button>
                ))}
              </div>
              <div className="draft-reference">{referencePane(section)}</div>
            </div>
            <div className="draft-column">
              {flagList(flags.filter((f) => section.ids.includes(f.anchor)))}
              {editing ? (
                <textarea className="draft-text draft-item-text draft-editor" aria-label="Section text" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} />
              ) : (
                <div className="draft-text note-editor">
                  {isCut(section.text) && <p className="template-empty-hint">Cut as not needed.</p>}
                  {blocksOf(sectionBody(note.content, current)).length > 0 && (
                    <DraftBlocks body={sectionBody(note.content, current)} marker={sourceMarker(section.text)} path={path} onCut={(block) => cut(cutBlock(note.content, current, block))} />
                  )}
                </div>
              )}
              {editing ? (
                <div className="draft-actions">
                  <button className="dialog-action" onClick={() => setTyped(null)}>
                    Cancel
                  </button>
                  <button className="dialog-action-primary draft-approve" onClick={saveEdit}>
                    Save
                  </button>
                </div>
              ) : (
                <div className="draft-actions">
                  <button className="dialog-action" onClick={() => {
                    editedFrom.current = sectionBody(note.content, current)
                    setError(null)
                    setTyped(editedFrom.current)
                  }}>
                    Edit
                  </button>
                  {lastCut && lastCut.after === section.text && (
                    <button className="dialog-action" onClick={undoCut}>
                      Undo cut
                    </button>
                  )}
                  {slidesPath && (
                    <button className="dialog-action" onClick={() => void saveCase(section)} title="Keep this section and its slides as a candidate test case for note generation">
                      Save as test case
                    </button>
                  )}
                  <button className="dialog-action danger draft-reject" onClick={() => void reject(section)}>
                    Reject
                  </button>
                  {!isCut(section.text) && (
                    <>
                      <button
                        className="dialog-action"
                        title="Leave this section out of the note"
                        onClick={() => {
                          cut(cutSection(note.content, current))
                          advance(section.id)
                        }}
                      >
                        Not needed
                      </button>
                      <button className="dialog-action-primary draft-approve" onClick={() => approve(section)} aria-pressed={approved.includes(section.id)}>
                        {approved.includes(section.id) ? 'Approved' : 'Approve'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
        <div className="settings-panel-footer draft-footer">
          <span className="course-counts">
            {sections.filter(isDone).length} of {sections.length} sections approved
          </span>
          {open.length > 0 && (
            <button className="dialog-action" disabled={editing || flagged < 0} onClick={() => setIndex(flagged)}>
              {open.length} flag{open.length === 1 ? '' : 's'} to resolve
            </button>
          )}
          {open.length > 0 && (
            <button className="dialog-action" onClick={() => setOverridden(path, [...new Set([...overridden, ...open.map((f) => f.key)])])}>
              Override all
            </button>
          )}
          {slidesPath && (
            <button className="dialog-action" disabled={judging} onClick={() => void runJudge()}>
              {judging ? 'Checking…' : 'Run AI check'}
            </button>
          )}
          <button className="dialog-action-primary" disabled={editing || !allApproved} onClick={() => void approveNote()}>
            Approve note
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
