import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, fireEvent, waitFor } from '@testing-library/react'
import type { Editor } from '@tiptap/core'
import { invoke } from '@tauri-apps/api/core'
import { mountEditor, type EditorHost, type EditorOptions, type EmbeddedEditor } from './index'

// Runs in the `embed` Vitest project: Tauri modules and the cut app modules
// resolve to their stand-ins, exactly as in the embed bundle.

const NOTE = '---\ntags: [a]\n---\n# Title\n\nBody text.\n'
const OTHER = { id: '1', title: 'Other', path: '/ws/Other.md', workspace: '/ws', updatedAt: 0 }

function fakeHost(backend: EditorHost['backend'] = {}) {
  return {
    backend,
    onChange: vi.fn<(content: string) => void>(),
    openNote: vi.fn<(path: string) => void>(),
    openUrl: vi.fn<(url: string) => Promise<void>>().mockResolvedValue(undefined),
    confirm: vi.fn<(text: string) => Promise<boolean>>().mockResolvedValue(false),
    message: vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    showError: vi.fn<(text: string) => void>(),
  } satisfies EditorHost
}

let mounted: EmbeddedEditor | undefined

async function mount(content: string, host = fakeHost(), options: Partial<EditorOptions> = {}) {
  const element = document.body.appendChild(document.createElement('div'))
  await act(async () => {
    mounted = mountEditor(element, host, { workspace: '/ws', notePath: '/ws/Note.md', content, ...options })
  })
  const editor = await waitFor(() => {
    const view = element.querySelector<HTMLElement & { editor?: Editor }>('.note-editor > .ProseMirror')
    if (!view?.editor) throw new Error('editor not mounted')
    return view.editor
  })
  const embedded = mounted as EmbeddedEditor
  return { element, host, editor, embedded }
}

function append(editor: Editor, text: string) {
  act(() => {
    editor.commands.insertContentAt(editor.state.doc.content.size, `<p>${text}</p>`)
  })
}

afterEach(() => {
  act(() => mounted?.destroy())
  mounted = undefined
  document.body.replaceChildren()
})

describe('mountEditor', () => {
  it('shows the note body without the app shell and keeps the frontmatter out of it', async () => {
    const { element } = await mount(NOTE)

    expect(element.querySelector('.ProseMirror h1')?.textContent).toBe('Title')
    expect(element.querySelector('.ProseMirror')?.textContent).not.toContain('tags')
  })

  it("puts the editor in the app's pane layout, which scrolls it and anchors the find bar", async () => {
    const { element } = await mount(NOTE)

    expect(
      element.querySelector(':scope > .editor-group > .editor-body > .editor-scroll > .editor-pane .ProseMirror'),
    ).not.toBeNull()
  })

  it('reports an edit as the whole file, frontmatter unchanged', async () => {
    const { editor, host } = await mount(NOTE)

    append(editor, 'More')

    const saved = host.onChange.mock.lastCall?.[0]
    expect(saved?.startsWith('---\ntags: [a]\n---\n# Title')).toBe(true)
    expect(saved).toContain('More')
  })

  it('starts with undo history off', async () => {
    const { editor } = await mount(NOTE)

    expect(editor.extensionManager.extensions.map((e) => e.name)).not.toContain('undoRedo')
  })

  it('shows text the host sends, including an undo back to the opening text', async () => {
    const { element, editor, embedded } = await mount(NOTE)
    append(editor, 'More')

    await act(async () => embedded.update({ content: NOTE }))

    expect(element.querySelector('.ProseMirror')?.textContent).not.toContain('More')
  })

  // One HTML wrapper around more blocks than the saver searches stays unmatched.
  const UNMATCHED = `<div class="x">\n\n${'p\n\n'.repeat(101)}</div>\n`

  it('shows a note it cannot save as read-only, and says why', async () => {
    const { element, editor, host } = await mount(UNMATCHED)
    const before = editor.getText()

    append(editor, 'More')

    expect(editor.getText()).toBe(before)
    expect(element.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false')
    expect(element.querySelector('.conflict-bar[role="status"]')?.textContent).toContain('Source')
    expect(host.onChange).not.toHaveBeenCalled()
  })

  it('takes text saved from the source, and is editable again once it can be saved', async () => {
    const { element, editor, embedded, host } = await mount(UNMATCHED)

    await act(async () => embedded.update({ content: UNMATCHED.replace('p', 'from source') }))

    expect(editor.getText()).toContain('from source')
    expect(editor.isEditable).toBe(false)

    await act(async () => embedded.update({ content: NOTE }))
    append(editor, 'More')

    expect(element.querySelector('.conflict-bar[role="status"]')).toBeNull()
    expect(host.onChange.mock.lastCall?.[0]).toContain('More')
  })

  it('reads an embedded note through the host, and again when the host says it changed', async () => {
    const openNote = vi.fn().mockResolvedValue('First version')
    const { element, embedded } = await mount('![[Other]]\n', fakeHost({ open_note: openNote }), { notes: [OTHER] })

    await waitFor(() => expect(element.textContent).toContain('First version'))
    expect(openNote).toHaveBeenCalledWith({ workspace: '/ws', path: '/ws/Other.md' })

    openNote.mockResolvedValue('Second version')
    act(() => embedded.filesChanged(['/ws/Other.md']))

    await waitFor(() => expect(element.textContent).toContain('Second version'))
  })

  it('tells the person when the editor needs a call the host does not handle', async () => {
    // The embed view swallows a failed read, so visibility cannot rely on the caller.
    const { host } = await mount('![[Other]]\n', fakeHost(), { notes: [OTHER] })

    await waitFor(() => expect(host.showError).toHaveBeenCalledWith(expect.stringContaining('open_note')))
  })

  it('rejects an unhandled call with an error naming it', async () => {
    await mount(NOTE)

    await expect(invoke('write_ink', {})).rejects.toThrow('write_ink')
  })

  it('tells the person once per name, however often the call is made', async () => {
    const { host } = await mount(NOTE)

    await expect(invoke('format_code', {})).rejects.toThrow()
    await expect(invoke('format_code', {})).rejects.toThrow()
    await expect(invoke('save_settings', {})).rejects.toThrow()

    expect(host.showError.mock.calls).toEqual([
      [expect.stringContaining('format_code')],
      [expect.stringContaining('save_settings')],
    ])
  })

  it('opens a resolved wiki-link through the host and creates nothing for a missing one', async () => {
    const createNote = vi.fn()
    const { element, host } = await mount('[[Other]] [[Missing]]\n', fakeHost({ create_note: createNote }), {
      notes: [OTHER],
    })
    await waitFor(() => expect(element.querySelectorAll('.wiki-link')).toHaveLength(2))
    const [found, missing] = element.querySelectorAll('.wiki-link')

    fireEvent.click(found as Element)
    fireEvent.click(missing as Element)

    expect(host.openNote).toHaveBeenCalledWith('/ws/Other.md')
    expect(host.openNote).toHaveBeenCalledTimes(1)
    expect(createNote).not.toHaveBeenCalled()
  })

  it('shows a placeholder for a Bases embed', async () => {
    const { element } = await mount('![[Board.base]]\n', fakeHost(), { canvases: ['/ws/Board.base'] })

    await waitFor(() => expect(element.textContent).toContain('Bases are not shown here'))
  })

  it('inserts a new diagram through the host when the diagram command runs', async () => {
    const ensure = vi.fn().mockResolvedValue('/ws/Note.diagrams')
    const write = vi.fn().mockResolvedValue(undefined)
    const { editor } = await mount(NOTE, fakeHost({ ensure_diagrams_dir: ensure, write_diagram: write }))

    act(() => editor.storage.noteContext.openDiagramDialog?.(editor, null))

    await waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    expect(ensure).toHaveBeenCalledWith({ notePath: '/ws/Note.md' })
  })

  it('names the diagram when inserting one fails', async () => {
    const ensure = vi.fn().mockRejectedValue(new Error('disk full'))
    const { editor, host } = await mount(NOTE, fakeHost({ ensure_diagrams_dir: ensure }))

    act(() => editor.storage.noteContext.openDiagramDialog?.(editor, null))

    await waitFor(() => expect(host.showError).toHaveBeenCalledWith("Couldn't insert the diagram: disk full"))
    expect(host.message).not.toHaveBeenCalled()
  })

  describe('left-out features', () => {
    const FEATURES_NOTE = '# T\n\nSee Theorem 3.2 and src/main.cpp:58.\n\n```json\n{"a":1}\n```\n\n```python\nx = 1\n```\n'

    it('offers no toolbar entry for ink or the exercise sheet', async () => {
      const { element } = await mount(NOTE)

      expect(element.querySelector('[aria-label="Insert ink canvas"]')).toBeNull()
      expect(element.querySelector('[aria-label="Exercise sheet"]')).toBeNull()
      expect(element.querySelector('[aria-label="Insert equation"]')).not.toBeNull()
    })

    it('offers no slash command for ink, tasks or expected output', async () => {
      const { editor } = await mount(NOTE)

      append(editor, '/')
      act(() => editor.commands.focus('end'))

      await waitFor(() => expect(document.querySelector('.slash-menu')).not.toBeNull())
      const titles = [...document.querySelectorAll('.slash-item-title')].map((e) => e.textContent)
      expect(titles).toContain('Table')
      for (const gone of ['Ink Block', 'Split Into Tasks', 'Add Next Task', 'Expected Output']) {
        expect(titles).not.toContain(gone)
      }
    })

    it('formats JSON code blocks only', async () => {
      const { element } = await mount(FEATURES_NOTE)

      await waitFor(() => expect(element.querySelectorAll('.code-block-actions')).toHaveLength(2))
      const [json, python] = [...element.querySelectorAll('.code-block-actions')]
      expect(json?.querySelector('.code-block-format')).not.toBeNull()
      expect(python?.querySelector('.code-block-format')).toBeNull()
    })

    it('looks up no cross-references, code links or backlinks and checks no spelling', async () => {
      const backend = {
        resolve_cross_refs: vi.fn().mockResolvedValue([]),
        resolve_code_links: vi.fn().mockResolvedValue([]),
        spell_check: vi.fn().mockResolvedValue([]),
      }
      const { host } = await mount(FEATURES_NOTE, fakeHost(backend))

      await act(async () => new Promise((resolve) => setTimeout(resolve, 300)))

      for (const call of Object.values(backend)) expect(call).not.toHaveBeenCalled()
      expect(host.showError).not.toHaveBeenCalled()
    })
  })

  it('says so when the flashcard command runs', async () => {
    const { editor, host } = await mount(NOTE)

    act(() => editor.storage.noteContext.openFlashcardDialog?.(editor, { from: 1, to: 1 }))

    expect(host.showError).toHaveBeenCalledWith(expect.stringMatching(/flashcard/i))
  })
})
