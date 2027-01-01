import type { Editor } from '@tiptap/core'
import { message } from '@tauri-apps/plugin-dialog'
import { blockSaver, type BlockSaver } from './blockSource'
import { isHeld, lockBlocks, touchesLocked } from './extensions/SourceOnly'

const UNSAVEABLE =
  "This note can't be saved from the rich editor without changing text you didn't edit, so your changes here are not saved. Use the Source button to edit it instead."
const NOT_REWRITABLE =
  'This holds blocks the rich editor would lose content from, so it cannot be rewritten here. Nothing was changed.'

const STILL_READING = 'This note is still being read. Try again in a moment.'

/** Whether rewriting `from` to `to` from the editor would lose content; says so if it would. */
export function refuseRewrite(editor: Editor, from?: number, to?: number): boolean {
  if (!touchesLocked(editor.state, from, to)) return false
  void message(isHeld(editor.state) ? STILL_READING : NOT_REWRITABLE)
  return true
}

/**
 * What one editor's note reads as on disk: turns edits into new text in which
 * untouched blocks keep their bytes.
 */
export function noteSaving(loaded: string) {
  let source = loaded
  let reported: string | null = null
  // Built at the first edit: reading a note's blocks is not free.
  let saver: BlockSaver | null = null
  let warned = false

  const saverFor = (editor: Editor) => (saver ??= blockSaver(editor, source))
  const warn = () => {
    if (!warned) void message(UNSAVEABLE)
    warned = true
  }

  return {
    holds: (text: string) => text === (reported ?? source),
    load(text: string) {
      source = text
      reported = null
      saver = null
      warned = false
    },
    /** The note's new text after an edit, or null where there is nothing to write. */
    textAfter(editor: Editor): string | null {
      const text = saverFor(editor).save(editor.state.doc)
      if (text === null) warn()
      if (text === null || text === (reported ?? source)) return null
      reported = text
      return text
    },
    /**
     * Locks what the editor cannot write back of the freshly loaded note: single
     * blocks, or all of it where they cannot be matched to the source.
     */
    lock(editor: Editor) {
      const { mapped, sourceOnly } = saverFor(editor)
      lockBlocks(editor, mapped ? sourceOnly() : null)
    },
    /** Whether the whole note may be rewritten from the editor; says so if not. */
    allowRewrite(editor: Editor): boolean {
      // Before saverFor, which reads the whole note.
      if (isHeld(editor.state)) return !refuseRewrite(editor)
      const { mapped } = saverFor(editor)
      if (!mapped) warn()
      return mapped && !refuseRewrite(editor)
    },
  }
}
