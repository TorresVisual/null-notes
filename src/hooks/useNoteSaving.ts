import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { noteSaving } from '../editor/noteSaving'
import { holdBlocks, lockBlocks } from '../editor/extensions/SourceOnly'

// Reading a note's blocks freezes the window for about a second at 200k
// characters, so past this size the note is shown first.
const SHOWN_FIRST = 50_000

/** Runs `run` in a task of its own once the page has been painted; returns a cancel. */
function afterPaint(run: () => void): () => void {
  // A hidden page paints no frame, so this does not wait for one forever.
  let timer = window.setTimeout(() => {
    cancelAnimationFrame(frame)
    run()
  }, 3000)
  const frame = requestAnimationFrame(() => {
    clearTimeout(timer)
    timer = window.setTimeout(run)
  })
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}

/** `reportEdit` passes an editor's new text to `onChange`, if there is any to write. */
export function useNoteSaving(content: string, onChange: (markdown: string) => void) {
  const [saving] = useState(() => noteSaving(content))
  const reportEdit = useCallback(
    (editor: Editor) => {
      const markdown = saving.textAfter(editor)
      if (markdown !== null) onChange(markdown)
    },
    [saving, onChange],
  )
  const cancelLock = useRef<() => void>(undefined)
  /** `saving.lock` for text just put in the editor, which refuses changes until it ran. */
  const lock = useCallback(
    (editor: Editor, text: string) => {
      cancelLock.current?.()
      if (text.length <= SHOWN_FIRST) return saving.lock(editor)
      holdBlocks(editor)
      cancelLock.current = afterPaint(() => {
        if (editor.isDestroyed) return
        try {
          saving.lock(editor)
        } catch (error) {
          // Read-only with the bar that says so, not held without a word.
          console.error(error)
          lockBlocks(editor, null)
        }
      })
    },
    [saving],
  )
  useEffect(() => () => cancelLock.current?.(), [])
  return { saving, reportEdit, lock }
}
