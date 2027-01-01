// Blocks the editor cannot write back without losing something. They are marked,
// refuse changes, and so are saved byte for byte (see blockSource.ts).
import { Extension, type Editor } from '@tiptap/core'
import { isHistoryTransaction } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { ReplaceAroundStep, ReplaceStep, type Step } from '@tiptap/pm/transform'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { isEmptyParagraph } from '../blockMap'

/** The locked blocks; null for all of it, 'pending' while they are not yet known. */
type Locked = Set<PMNode> | null | 'pending'

const KEY = new PluginKey<Locked>('sourceOnly')

/** Meta of a transaction that loads new text from disk, locked blocks and all. */
export const SOURCE_ONLY_RELOAD = 'sourceOnlyReload'

interface Range {
  from: number
  to: number
}

function lockedIn(doc: PMNode, locked: Locked | undefined): Range[] {
  const found: Range[] = []
  if (locked === 'pending' || !locked?.size) return found
  doc.descendants((node, pos) => {
    if (node.isInline || !locked.has(node)) return true
    found.push({ from: pos, to: pos + node.nodeSize })
    return false
  })
  return found
}

/**
 * The locked blocks after `tr`: those from before, any rebuilt where they stood
 * (by Enter at their end) and any copy put in whole. Text that merely comes to
 * read like a locked block is not one.
 */
function follow(tr: Transaction, locked: Set<PMNode>): Set<PMNode> {
  const added: PMNode[] = []
  for (const { from } of lockedIn(tr.before, locked)) {
    const was = tr.before.nodeAt(from)
    const now = tr.doc.nodeAt(tr.mapping.map(from))
    if (was && now && now !== was && now.eq(was)) added.push(now)
  }
  for (const step of tr.steps) {
    if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep)) continue
    step.slice.content.descendants((node) => {
      // Empty paragraphs all read the same, so for them only the block itself counts.
      if (node.isInline || isEmptyParagraph(node) || locked.has(node)) return
      if (Array.from(locked).some((other) => other.eq(node))) added.push(node)
    })
  }
  return added.length ? new Set([...locked, ...added]) : locked
}

/** Whether `step` is Enter at the end of the block: it is closed and a new one opened. */
function splitsAfter(step: ReplaceStep, doc: PMNode, to: number): boolean {
  const { openStart, openEnd, size } = step.slice
  if (step.from !== step.to || openStart !== openEnd || !openStart || size !== 2 * openStart) return false
  const at = doc.resolve(step.from)
  return at.parentOffset === at.parent.content.size && to - step.from <= openStart
}

/**
 * Whether `step` may run on `doc` beside a locked block spanning positions
 * `from` to `to`. The block may be deleted, moved or replaced along with its
 * surroundings, never altered.
 */
function mayTouch(step: Step, doc: PMNode, { from, to }: Range): boolean {
  const range = step as unknown as { from?: number; to?: number; pos?: number }
  // Steps without a range change the one node at `pos`, or the document's attributes.
  if (range.from === undefined || range.to === undefined) {
    return range.pos === undefined || range.pos < from || range.pos >= to
  }
  if (range.to <= from || range.from >= to) return true
  // A list item around the block changed, its checkbox say: the content stays.
  if (step instanceof ReplaceAroundStep) {
    const around = step.from < from && step.to > to
    return around && step.gapFrom === step.from + 1 && step.gapTo === step.to - 1 && step.slice.size === 2
  }
  if (!(step instanceof ReplaceStep)) return false
  if (step.from > from || step.to < to) return splitsAfter(step, doc, to)
  // Something else put exactly in its place is an edit of the block.
  return step.slice.size === 0 || step.from < from || step.to > to
}

/** The whole document read back from rewritten Markdown, as setContent does. */
function replacesDocument(tr: Transaction): boolean {
  if (tr.getMeta('preventUpdate') === undefined) return false
  return tr.steps.some(
    (step, i) => step instanceof ReplaceStep && step.from === 0 && step.to === tr.docs[i]?.content.size,
  )
}

/**
 * Locks these blocks of the editor's document, replacing any locked before.
 * With null the whole document is locked: nothing in it can change.
 */
export function lockBlocks(editor: Editor, blocks: Set<PMNode> | null): void {
  editor.view.dispatch(editor.state.tr.setMeta(KEY, blocks).setMeta('addToHistory', false))
}

/** Refuses every change until `lockBlocks` says which blocks are locked. */
export function holdBlocks(editor: Editor): void {
  editor.view.dispatch(editor.state.tr.setMeta(KEY, 'pending').setMeta('addToHistory', false))
}

/** Whether the locked blocks are still unknown, and so nothing can change yet. */
export function isHeld(state: EditorState): boolean {
  return KEY.getState(state) === 'pending'
}

/** Whether any locked block lies at least partly between `from` and `to`. */
export function touchesLocked(state: EditorState, from = 0, to = state.doc.content.size): boolean {
  if (isDocumentLocked(state) || isHeld(state)) return true
  return lockedIn(state.doc, KEY.getState(state)).some((block) => block.from < to && block.to > from)
}

export function isDocumentLocked(state: EditorState): boolean {
  return KEY.getState(state) === null
}

export const SourceOnly = Extension.create({
  name: 'sourceOnly',

  addProseMirrorPlugins() {
    return [
      new Plugin<Locked>({
        key: KEY,
        state: {
          init: () => new Set(),
          apply(tr, locked) {
            const set = tr.getMeta(KEY) as Locked | undefined
            if (set !== undefined) return set
            return tr.docChanged && locked !== 'pending' && locked?.size ? follow(tr, locked) : locked
          },
        },
        filterTransaction(tr, state) {
          const locked = KEY.getState(state)
          // What a plugin appends to a reload belongs to it.
          if ((tr.getMeta('appendedTransaction') ?? tr).getMeta(SOURCE_ONLY_RELOAD)) return true
          if (locked === null || locked === 'pending') return !tr.docChanged
          // Undo and redo only take back what was allowed.
          if (!locked?.size || isHistoryTransaction(tr)) return true
          if (replacesDocument(tr)) return !touchesLocked(state)
          return tr.steps.every((step, i) => {
            const doc = tr.docs[i] as PMNode
            return lockedIn(doc, locked).every((block) => mayTouch(step, doc, block))
          })
        },
        props: {
          decorations(state) {
            const ranges = lockedIn(state.doc, KEY.getState(state))
            return DecorationSet.create(
              state.doc,
              ranges.map(({ from, to }) => Decoration.node(from, to, { 'data-source-only': '' })),
            )
          },
        },
      }),
    ]
  },
})
