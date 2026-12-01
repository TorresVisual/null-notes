// Test support: a whole note, frontmatter included, in an editor with its saver.
import { Editor } from '@tiptap/core'
import { splitFrontmatter } from '../lib/frontmatter'
import { blockSaver } from './blockSource'
import { coreExtensions } from './extensions'
import { lockBlocks } from './extensions/SourceOnly'

export function openNote(content: string) {
  const { frontmatter, body } = splitFrontmatter(content)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new Editor({ element, extensions: coreExtensions, content: body })
  editor.on('destroy', () => element.remove())
  const saver = blockSaver(editor, body)
  lockBlocks(editor, saver.sourceOnly())
  return {
    editor,
    frontmatter,
    body,
    mapped: saver.mapped,
    /** The file as it would be written, or null where nothing may be. */
    save() {
      const saved = saver.save(editor.state.doc)
      return saved === null ? null : frontmatter + saved
    },
  }
}

export type OpenNote = ReturnType<typeof openNote>
