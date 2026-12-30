import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import { NoteEditor } from './NoteEditor'
import { useSettingsStore, DEFAULT_SETTINGS } from '../store/settings'
import { rememberPosition } from '../lib/notePositions'
import type { Editor } from '@tiptap/core'
import { confirm, message } from '@tauri-apps/plugin-dialog'

vi.mock('@tauri-apps/plugin-dialog', () => ({
  confirm: vi.fn().mockResolvedValue(false),
  message: vi.fn().mockResolvedValue(undefined),
}))

afterEach(() => {
  cleanup()
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS })
})

describe('NoteEditor code-block theme/font-size wiring (P11-4)', () => {
  it('sets data-code-theme from the settings store, defaulting to material-ocean', () => {
    const { container } = render(
      <NoteEditor
        content=""
        notePath="/note.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )
    expect(container.querySelector('.note-editor')?.getAttribute('data-code-theme')).toBe('material-ocean')
  })

  it('reflects a non-default codeTheme setting', () => {
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, codeTheme: 'one-dark' } }))

    const { container } = render(
      <NoteEditor
        content=""
        notePath="/note.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )

    expect(container.querySelector('.note-editor')?.getAttribute('data-code-theme')).toBe('one-dark')
  })

  it('sets --code-font-size from codeFontSizePx, independent of prose settings', () => {
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, codeFontSizePx: 18 } }))

    const { container } = render(
      <NoteEditor
        content=""
        notePath="/note.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )

    const el = container.querySelector('.note-editor') as HTMLElement
    expect(el.style.getPropertyValue('--code-font-size')).toBe('18px')
  })
})

describe('NoteEditor tab switch (#14)', () => {
  it('does not flushSync a wiki-link node view mount from inside the content-sync effect', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { rerender, container } = render(
      <NoteEditor
        content=""
        notePath="/note-a.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )

    // Switching tabs changes `content` (and `notePath`) in one commit, the
    // same shape as the real TabBar — this is what used to fire the effect's
    // setContent() synchronously inside React's passive-effect flush.
    rerender(
      <NoteEditor
        content='<p><span data-type="wiki-link" data-title="Missing Note"></span></p>'
        notePath="/note-b.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )

    await waitFor(() => expect(container.querySelector('.wiki-link-missing')).toBeInTheDocument())

    const flushSyncWarning = errorSpy.mock.calls.find((call) =>
      String(call[0]).includes('flushSync was called from inside a lifecycle method'),
    )
    expect(flushSyncWarning).toBeUndefined()

    errorSpy.mockRestore()
  })
})

describe('NoteEditor cursor restore (#31)', () => {
  it('places the cursor at the remembered fraction through the document, not the raw editor coordinate space', async () => {
    // 0.5 through a 10-character paragraph — the doc is
    // `<p>0123456789</p>`, size 12, so the caret should land at doc position
    // 6 (offset 5 inside the text, between "01234" and "56789").
    rememberPosition('/fraction.md', { cursorFraction: 0.5 })

    render(
      <NoteEditor
        content="0123456789"
        notePath="/fraction.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={() => {}}
        onFlashcardCommand={() => {}}
      />,
    )

    await waitFor(() => {
      const selection = window.getSelection()
      expect(selection?.anchorOffset).toBe(5)
    })
  })
})

describe('command:split-tasks focus guard', () => {
  it('only prompts for the focused editor when two are mounted', async () => {
    const { container } = render(
      <>
        <NoteEditor content="Exercise 1" notePath="/ws/a.md" spellcheck={false} spellcheckLanguage="en" onChange={() => {}} onFlashcardCommand={() => {}} />
        <NoteEditor content="Exercise 2" notePath="/ws/b.md" spellcheck={false} spellcheckLanguage="en" onChange={() => {}} onFlashcardCommand={() => {}} />
      </>,
    )
    const [firstPm, secondPm] = Array.from(container.querySelectorAll('.ProseMirror'))
    if (!firstPm || !secondPm) throw new Error('expected two mounted editors')
    await waitFor(() => expect(firstPm.textContent).toContain('Exercise 1'))
    ;(secondPm as HTMLElement).focus()

    window.dispatchEvent(new Event('command:split-tasks'))

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
  })
})

describe('NoteEditor accessible name', () => {
  it('labels the one editable textbox and leaves the wrapper out of the a11y tree', async () => {
    const { container } = render(
      <NoteEditor content="Hello" notePath="/ws/a.md" spellcheck={false} spellcheckLanguage="en" onChange={() => {}} onFlashcardCommand={() => {}} />,
    )
    await waitFor(() => expect(container.querySelector('.ProseMirror')).not.toBeNull())

    const textboxes = container.querySelectorAll('[role="textbox"]')
    expect(textboxes).toHaveLength(1)
    expect(textboxes[0]).toHaveAttribute('aria-label', 'Note')
    expect(textboxes[0]).toHaveAttribute('aria-multiline', 'true')
    expect(textboxes[0]).toHaveClass('ProseMirror')
  })
})

describe('NoteEditor undo history', () => {
  it('is on unless the caller turns it off', () => {
    const { container } = render(
      <NoteEditor content="hello" notePath="/note.md" spellcheck={false} spellcheckLanguage="en" onChange={() => {}} onFlashcardCommand={() => {}} />,
    )
    const { editor } = container.querySelector('.ProseMirror') as unknown as { editor: Editor }

    editor.commands.insertContentAt(1, 'well ')
    editor.commands.undo()

    expect(editor.getText()).toBe('hello')
  })
})

describe('NoteEditor saving', () => {
  // Wrapped lines and `>`, which a whole-note serialisation would both change.
  const NOTE = 'a > b\nwrapped\n\nedit\n'
  function open(content: string, onChange = vi.fn<(markdown: string) => void>()) {
    const element = (text: string) => (
      <NoteEditor content={text} notePath="/note.md" spellcheck={false} spellcheckLanguage="en" onChange={onChange} onFlashcardCommand={() => {}} />
    )
    const { container, rerender } = render(element(content))
    const { editor } = container.querySelector('.ProseMirror') as unknown as { editor: Editor }
    // Straight after the last text of the last block.
    const type = (text: string) => editor.commands.insertContentAt(editor.state.doc.content.size - 1, text)
    return { editor, onChange, type, receive: (text: string) => rerender(element(text)) }
  }

  it('does not reapply the editor options while typing', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { editor, type, receive } = open(NOTE, onChange)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const setOptions = vi.spyOn(editor, 'setOptions')

    type('x')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    // The host hands the saved text back, as the app does.
    receive(onChange.mock.lastCall?.[0] ?? '')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(setOptions).not.toHaveBeenCalled()
  })

  it('writes nothing when a note is opened and visited by the caret', () => {
    const { editor, onChange } = open('a > b [docs](https://example.com)\nwrapped\n\n```\ncode\n```\n')

    editor.view.dom.dispatchEvent(new FocusEvent('focus'))
    editor.commands.setTextSelection(2)
    editor.view.dom.dispatchEvent(new FocusEvent('blur'))

    expect(onChange).not.toHaveBeenCalled()
  })

  it('reports an edit with every other byte as written', () => {
    const { onChange, type } = open(NOTE)

    type('!')

    expect(onChange).toHaveBeenLastCalledWith('a > b\nwrapped\n\nedit!\n')
  })

  it('reports the original text again once an edit is taken back', () => {
    const { editor, onChange, type } = open(NOTE)

    type('!')
    editor.commands.undo()

    expect(onChange).toHaveBeenLastCalledWith(NOTE)
  })

  it('keeps the bytes of text that arrived from elsewhere', () => {
    const { onChange, type, receive } = open(NOTE)
    type('!')

    receive('c > d\nwrapped\n\nedit\n')
    type('?')

    expect(onChange).toHaveBeenLastCalledWith('c > d\nwrapped\n\nedit?\n')
  })

  it('rewrites the whole note on Format Note and edits that from then on', () => {
    const { editor, onChange, type, receive } = open(NOTE)
    editor.view.dom.focus()

    window.dispatchEvent(new Event('command:format-note'))
    const formatted = onChange.mock.lastCall?.[0] as string
    expect(formatted).toBe('a &gt; b wrapped\n\nedit')
    receive(formatted)
    type('!')

    expect(onChange).toHaveBeenLastCalledWith('a &gt; b wrapped\n\nedit!')
  })

  it('marks a source-only block on opening and again after new text arrives', () => {
    const { editor, receive } = open('## <a id="x"></a>Title\n\nedit\n')
    const marked = () => editor.view.dom.querySelectorAll('[data-source-only]').length
    expect(marked()).toBe(1)

    receive('## <a id="x"></a>Title\n\na <!-- c --> b\n')

    expect(marked()).toBe(2)
  })

  it('refuses Format Note where a block can only be edited as text', () => {
    vi.mocked(message).mockClear()
    const { editor, onChange } = open('## <a id="x"></a>Title\n\nedit\n')
    editor.view.dom.focus()

    window.dispatchEvent(new Event('command:format-note'))

    expect(onChange).not.toHaveBeenCalled()
    expect(message).toHaveBeenCalledTimes(1)
  })

  it('takes no typing and no Format Note for a note it cannot save block by block', () => {
    vi.mocked(message).mockClear()
    // An HTML wrapper around more blocks than the saver searches stays unmatched.
    const { editor, onChange, type } = open(`<div class="x">\n\n${'p\n\n'.repeat(101)}</div>\n`)
    const before = editor.getText()

    type('!')
    editor.view.dom.focus()
    window.dispatchEvent(new Event('command:format-note'))
    window.dispatchEvent(new Event('command:format-note'))

    expect(editor.getText()).toBe(before)
    expect(onChange).not.toHaveBeenCalled()
    expect(message).toHaveBeenCalledTimes(1)
    expect(vi.mocked(message).mock.lastCall?.[0]).toContain('Source')
  })
})

describe('NoteEditor content sync from another view of the same note', () => {
  const renderNote = (content: string) => (
    <NoteEditor
      content={content}
      notePath="/note.md"
      spellcheck={false}
      spellcheckLanguage="en"
      onChange={() => {}}
      onFlashcardCommand={() => {}}
    />
  )
  const editorOf = (container: HTMLElement) =>
    (container.querySelector('.ProseMirror') as unknown as { editor: Editor }).editor

  it('keeps the caret and stays out of undo history when text arrives from elsewhere', () => {
    const { container, rerender } = render(renderNote('hello world'))
    const editor = editorOf(container)
    editor.commands.setTextSelection(3)

    rerender(renderNote('hello brave world'))

    expect(editor.getText()).toBe('hello brave world')
    expect(editor.state.selection.from).toBe(3)
    expect(editor.can().undo()).toBe(false)
  })

  it('clamps the caret when the incoming text is shorter', () => {
    const { container, rerender } = render(renderNote('hello world'))
    const editor = editorOf(container)
    editor.commands.setTextSelection(10)

    rerender(renderNote('hi'))

    expect(editor.state.selection.from).toBeLessThanOrEqual(3)
  })
})
