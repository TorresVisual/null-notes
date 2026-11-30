import { useCallback, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { noteSaving } from '../editor/noteSaving'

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
  return { saving, reportEdit }
}
