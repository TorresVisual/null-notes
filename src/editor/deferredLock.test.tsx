import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import type { Editor } from '@tiptap/core'
import { NoteEditor } from './NoteEditor'
import { message } from '@tauri-apps/plugin-dialog'
import * as blocks from './blockSource'
import { refuseRewrite } from './noteSaving'

vi.mock('@tauri-apps/plugin-dialog', () => ({
  confirm: vi.fn().mockResolvedValue(false),
  message: vi.fn().mockResolvedValue(undefined),
}))

afterEach(cleanup)

// An anchor with no text: rewriting the block would lose it, so it is source-only.
const LOCKED = '<a name="here"></a>Anchored paragraph.'
const filler = (count: number) => `${'A plain paragraph of filler text that fills the note. '.repeat(5)}end.\n\n`.repeat(count)
// Ends in a table, after which the editor adds an empty paragraph of its own.
const large = (first: string) => `${first}\n\n${LOCKED}\n\n${filler(200)}| a | b |\n| --- | --- |\n| 1 | 2 |\n`

const props = (content: string, onChange: (markdown: string) => void) => (
  <NoteEditor content={content} notePath="/large.md" spellcheck={false} spellcheckLanguage="en" onChange={onChange} onFlashcardCommand={() => {}} />
)

const mount = (content: string) => {
  const onChange = vi.fn()
  const view = render(props(content, onChange))
  const editor = (view.container.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor
  return { ...view, editor, onChange }
}

const marked = (editor: Editor) => editor.view.dom.querySelectorAll('[data-source-only]').length
const type = (editor: Editor) => editor.commands.insertContentAt(1, 'typed ')

describe('opening a large note (null-ide#236)', () => {
  it('shows it before its blocks are read, refusing changes until then', async () => {
    const { editor, onChange, queryByRole, queryByText } = mount(large('First.'))

    expect(editor.view.dom.textContent).toContain('First.')
    expect(marked(editor)).toBe(0)
    type(editor)
    expect(editor.state.doc.firstChild?.textContent).toBe('First.')
    // Not the note that can never be saved: no warning for this short wait.
    expect(queryByText(/Read-only/)).toBeNull()
    expect(queryByRole('toolbar')).not.toBeNull()

    await waitFor(() => expect(marked(editor)).toBe(1), { timeout: 20000 })
    expect(onChange).not.toHaveBeenCalled()
    type(editor)
    expect(editor.state.doc.firstChild?.textContent).toBe('typed First.')
    expect(onChange).toHaveBeenCalledWith(`typed ${large('First.')}`)
  }, 60000)

  it('waits again when new text arrives from disk', async () => {
    const { editor, onChange, rerender } = mount(large('First.'))
    await waitFor(() => expect(marked(editor)).toBe(1), { timeout: 20000 })

    rerender(props(large('Second.'), onChange))
    expect(editor.state.doc.firstChild?.textContent).toBe('Second.')
    type(editor)
    expect(editor.state.doc.firstChild?.textContent).toBe('Second.')

    await waitFor(() => expect(marked(editor)).toBe(1), { timeout: 20000 })
    type(editor)
    expect(onChange).toHaveBeenCalledWith(`typed ${large('Second.')}`)
  }, 60000)

  it('says the note is still being read, not that a command would lose content', () => {
    const { editor } = mount(large('First.'))
    expect(refuseRewrite(editor)).toBe(true)
    expect(message).toHaveBeenLastCalledWith(expect.stringContaining('still being read'))
  })

  it('stays read-only and says so if its blocks cannot be read', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const saver = vi.spyOn(blocks, 'blockSaver').mockImplementation(() => {
      throw new Error('unreadable')
    })
    const { editor, findByText } = mount(large('First.'))

    expect(await findByText(/Read-only/, {}, { timeout: 20000 })).not.toBeNull()
    type(editor)
    expect(editor.state.doc.firstChild?.textContent).toBe('First.')
    expect(error).toHaveBeenCalled()
    saver.mockRestore()
    error.mockRestore()
  }, 60000)

  it('locks a small note at once', () => {
    const { editor } = mount(`First.\n\n${LOCKED}`)
    expect(marked(editor)).toBe(1)
  })
})
