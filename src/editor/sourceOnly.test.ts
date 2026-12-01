import { afterEach, describe, expect, it } from 'vitest'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import { openNote, type OpenNote } from './blockSourceHarness'

const OPEN_NOTES: OpenNote[] = []
afterEach(() => OPEN_NOTES.splice(0).forEach((note) => note.editor.destroy()))

function load(content: string): OpenNote {
  const note = openNote(content)
  OPEN_NOTES.push(note)
  return note
}

/** The position straight before the first occurrence of `text`. */
function at(note: OpenNote, text: string): number {
  let found: number | null = null
  note.editor.state.doc.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? '').indexOf(text) : -1
    if (found === null && index !== -1) found = pos + index
  })
  if (found === null) throw new Error(`"${text}" is not in the document`)
  return found
}

function type(note: OpenNote, before: string, typed = '!') {
  note.editor.view.dispatch(note.editor.state.tr.insertText(typed, at(note, before)))
}

/** The top-level block holding `text`. */
function block(note: OpenNote, text: string): { node: PMNode; from: number; to: number } {
  const $pos = note.editor.state.doc.resolve(at(note, text))
  return { node: $pos.node(1), from: $pos.before(1), to: $pos.after(1) }
}

const marked = (note: OpenNote) =>
  Array.from(note.editor.view.dom.querySelectorAll('[data-source-only]'), (element) => element.textContent)

const LOSSY: [string, string, string][] = [
  ['an anchor in a heading', '## <a id="x"></a>Title', 'Title'],
  ['a centred image', '<p align="center"><img src="a.png">Logo</p>', 'Logo'],
  ['an inline comment', 'Title <!-- why --> here', 'Title'],
  ['an unknown tag', 'Title <Foo> here', 'Title'],
  ['a bare title tag', 'Title <title> here', 'Title'],
  ['a bare textarea tag', 'Title <textarea> here', 'Title'],
  ['two spaces inside inline code', 'Title `a  b`', 'Title'],
]

describe.each(LOSSY)('a block with %s', (_, source, text) => {
  const content = `${source}\n\nlast words\n`

  it('is marked, and the block beside it is not', () => {
    const note = load(content)
    expect(marked(note)).toHaveLength(1)
    expect(marked(note)[0]).toContain(text)
  })

  it('refuses typing and keeps its bytes while another block is edited', () => {
    const note = load(content)
    type(note, text)
    type(note, 'last')
    expect(note.save()).toBe(`${source}\n\n!last words\n`)
  })
})

const ANCHORED = '## <a id="x"></a>Setup'

describe('a source-only block beside one that reads the same', () => {
  const content = `${ANCHORED}\n\n## Setup\n`

  it('is the only one marked', () => {
    expect(marked(load(content))).toHaveLength(1)
  })

  it.each([
    ['the locked one', 0, '## Setup\n'],
    ['the plain one', 1, `${ANCHORED}\n`],
  ])('keeps the right bytes when %s is deleted', (_, index, expected) => {
    const note = load(content)
    const first = note.editor.state.doc.child(0).nodeSize
    const [from, to] = index ? [first, first + note.editor.state.doc.child(1).nodeSize] : [0, first]
    note.editor.view.dispatch(note.editor.state.tr.delete(from, to))
    expect(note.save()?.trim()).toBe(expected.trim())
  })

  it('leaves text typed elsewhere editable, whatever it reads', () => {
    const note = load('- <a id="x"></a>one\n\nfree\n')
    const from = at(note, 'free')
    note.editor.view.dispatch(note.editor.state.tr.insertText('one', from, from + 4))
    note.editor.view.dispatch(note.editor.state.tr.insertText('!', from + 3))
    expect(note.save()).toBe('- <a id="x"></a>one\n\none!\n')
  })
})

describe('a copy of a source-only block', () => {
  const content = `${ANCHORED}\n\nlast words\n`

  /** What the block handle's "duplicate" does. */
  function duplicate(note: OpenNote) {
    const { node, to } = block(note, 'Setup')
    note.editor.commands.insertContentAt(to, node.toJSON())
  }

  it('is written with the same bytes', () => {
    const note = load(content)
    duplicate(note)
    expect(note.save()).toBe(`${ANCHORED}\n\n${ANCHORED}\n\nlast words\n`)
  })

  it('is locked too', () => {
    const note = load(content)
    duplicate(note)
    const second = note.editor.state.doc.child(0).nodeSize + 1
    note.editor.view.dispatch(note.editor.state.tr.insertText('!', second))
    expect(note.save()).toBe(`${ANCHORED}\n\n${ANCHORED}\n\nlast words\n`)
  })

  it('can be undone where it replaced an empty line', () => {
    const note = load(content)
    note.editor.commands.insertContentAt(note.editor.state.doc.content.size, { type: 'paragraph' })
    const before = note.editor.state.doc
    const last = before.content.size - before.lastChild!.nodeSize
    // A new step in history, so that one undo takes back only the paste.
    note.editor.view.dispatch(closeHistory(note.editor.state.tr))
    const copy = block(note, 'Setup').node
    note.editor.view.dispatch(note.editor.state.tr.replaceWith(last, before.content.size, copy))
    note.editor.commands.undo()
    expect(note.editor.state.doc.eq(before)).toBe(true)
  })
})

describe('commands around a source-only block', () => {
  const content = `[docs](https://e.com) <a id="x"></a>here\n\nlast words\n`

  it('stays locked when the caret visits its link', () => {
    const note = load(content)
    note.editor.view.dom.dispatchEvent(new FocusEvent('focus'))
    note.editor.commands.setTextSelection(2)
    type(note, 'here')
    note.editor.commands.setTextSelection(note.editor.state.doc.content.size - 1)
    expect(note.save()).toBe(content)
  })

  it('cannot be rewritten by replacing the whole document', () => {
    const note = load(content)
    note.editor.commands.setContent('docs here\n\nlast words')
    expect(note.save()).toBe(content)
  })

  it('moves with its bytes into a list of another kind', () => {
    const note = load('- <a id="x"></a>one\n- two\n\ntext\n\n1. first\n')
    const { doc } = note.editor.state
    const item = doc.child(0).child(0)
    const end = doc.content.size - doc.lastChild!.nodeSize * Number(doc.lastChild!.type.name === 'paragraph') - 1
    const tr = note.editor.state.tr.insert(end, item)
    note.editor.view.dispatch(tr.delete(1, 1 + item.nodeSize))
    expect(note.save()).toBe('- two\n\ntext\n\n1. first\n2. <a id="x"></a>one\n')
  })

  it.each([
    ['a heading', `${ANCHORED}\n`, 'Setup', `${ANCHORED}\n\nnew\n`],
    ['a list item', '- <a id="x"></a>Setup\n', 'Setup', '- <a id="x"></a>Setup\n- new\n'],
  ])('takes a new line after %s on Enter', (_, source, text, expected) => {
    const note = load(source)
    note.editor.commands.setTextSelection(at(note, text) + text.length)
    note.editor.commands.keyboardShortcut('Enter')
    note.editor.commands.insertContent('new')
    expect(note.save()).toBe(expected)
  })

  it('replaces every other match', () => {
    const note = load(`${ANCHORED} word\n\nword and word\n`)
    const { view } = note.editor
    const ctrlF = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true })
    view.someProp('handleKeyDown', (handle) => (handle as (...args: unknown[]) => boolean | void)(view, ctrlF))
    const fill = (selector: string, value: string) => {
      const input = document.querySelector<HTMLInputElement>(selector)!
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    fill('.note-find-input', 'word')
    fill('.note-find-replace-input', 'x')
    document.querySelector<HTMLButtonElement>('.note-find-replace-all')!.click()
    expect(note.save()).toBe(`${ANCHORED} word\n\nx and x\n`)
  })
})

describe('inline code', () => {
  it('takes no formatting that would be written inside its backticks', () => {
    const note = load('a `code` b\n')
    const from = at(note, 'code')
    note.editor.view.dispatch(note.editor.state.tr.addMark(from, from + 4, note.editor.schema.mark('highlight')))
    type(note, 'b')
    expect(note.save()).toBe('a `code` !b\n')
  })
})

describe('deleting or moving a source-only block', () => {
  const SOURCE = '## <a id="x"></a>Title'
  const content = `first words\n\n${SOURCE}\n\nlast words\n`

  it('deletes it as a whole', () => {
    const note = load(content)
    const { from, to } = block(note, 'Title')
    note.editor.view.dispatch(note.editor.state.tr.delete(from, to))
    expect(note.save()).toBe('first words\n\n\nlast words\n')
  })

  it('goes with everything else when all is selected and deleted', () => {
    const note = load(content)
    note.editor.chain().selectAll().deleteSelection().run()
    expect(note.save()).not.toContain('Title')
  })

  it('is replaced by typing over a selection that spans it', () => {
    const note = load(content)
    note.editor.view.dispatch(note.editor.state.tr.insertText('X', at(note, 'words'), at(note, 'last') + 4))
    expect(note.save()).toBe('first X words\n')
  })

  // How a node view changes a block's attributes.
  it('refuses another block put exactly in its place', () => {
    const note = load(content)
    const { from, to } = block(note, 'Title')
    const other = note.editor.schema.nodes['paragraph']!.create(null, note.editor.schema.text('other'))
    note.editor.view.dispatch(note.editor.state.tr.replaceWith(from, to, other))
    expect(note.save()).toBe(content)
  })

  it('moves it with its bytes as written', () => {
    const note = load(content)
    const { node, from, to } = block(note, 'Title')
    note.editor.view.dispatch(note.editor.state.tr.delete(from, to).insert(0, node))
    expect(note.save()).toBe(`${SOURCE}\n\nfirst words\n\nlast words\n`)
  })

  it('stays locked after it moved', () => {
    const note = load(content)
    const { node, from, to } = block(note, 'Title')
    note.editor.view.dispatch(note.editor.state.tr.delete(from, to).insert(0, node))
    type(note, 'Title')
    expect(note.save()).toContain(SOURCE)
  })

  it.each([
    ['a selection reaching into it', (note: OpenNote) => note.editor.state.tr.delete(at(note, 'words'), at(note, 'tle'))],
    ['joining the next block to it', (note: OpenNote) => note.editor.state.tr.join(block(note, 'Title').to)],
    [
      'bold across the whole note',
      (note: OpenNote) =>
        note.editor.state.tr.addMark(0, note.editor.state.doc.content.size, note.editor.schema.mark('bold')),
    ],
    [
      'turning it into a paragraph',
      (note: OpenNote) => {
        const { from, to } = block(note, 'Title')
        return note.editor.state.tr.setBlockType(from, to, note.editor.schema.nodes['paragraph']!)
      },
    ],
  ])('refuses %s', (_, change) => {
    const note = load(content)
    note.editor.view.dispatch(change(note))
    expect(note.save()).toBe(content)
  })
})

describe('a source-only list item', () => {
  const content = '- <a id="x"></a>one\n- two\n  - nested\n'

  it('is the only item marked', () => {
    expect(marked(load(content))).toEqual(['one'])
  })

  it('keeps its bytes while its neighbours are edited', () => {
    const note = load(content)
    type(note, 'one')
    type(note, 'two')
    type(note, 'nested')
    expect(note.save()).toBe('- <a id="x"></a>one\n- !two\n  - !nested\n')
  })

  it('locks the block that loses content, not the item around it', () => {
    const note = load('- outer\n  - <!-- c --> inner\n')
    type(note, 'outer')
    expect(note.save()).toBe('- !outer\n  - <!-- c --> inner\n')
  })

  it('lets the item around it be ticked', () => {
    const note = load('- [ ] outer\n  - <!-- c --> inner\n')
    note.editor.view.dispatch(note.editor.state.tr.setNodeMarkup(1, undefined, { checked: true }))
    expect(note.save()).toBe('- [x] outer\n  - <!-- c --> inner\n')
  })
})

describe('Markdown the editor only reformats', () => {
  it.each([
    ['a setext heading', 'Title\n====='],
    ['a soft break', '**bold**\nTitle'],
    ['a reference link', '[Title][r]\n\n[r]: https://e.com'],
    ['an autolink', '<https://e.com> Title'],
    ['a done task', '- [X] Title'],
    ['a numbered list from three', '3. Title\n4. next'],
    ['a table', '| Title |\n|:--|\n| 1 |'],
    ['a tight item holding code', '- Title\n  ```\n  a  b\n  ```'],
    ['a tight item holding a quote', '- Title\n  > quoted'],
    ['a comment naming a tag', '<!-- drop the <script> later -->\n\nTitle'],
  ])('leaves %s editable', (_, content) => {
    expect(marked(load(`${content}\n`))).toEqual([])
  })
})
