import { afterEach, describe, expect, it } from 'vitest'
import { openNote, type OpenNote } from './blockSource'

const OPEN_NOTES: OpenNote[] = []
afterEach(() => OPEN_NOTES.splice(0).forEach((note) => note.editor.destroy()))

function load(content: string): OpenNote {
  const note = openNote(content)
  OPEN_NOTES.push(note)
  return note
}

/** Types `text` straight after the first occurrence of `after`. */
function type(note: OpenNote, after: string, text = '!') {
  let at: number | null = null
  note.editor.state.doc.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? '').indexOf(after) : -1
    if (at === null && index !== -1) at = pos + index + after.length
  })
  if (at === null) throw new Error(`"${after}" is not in the document`)
  note.editor.view.dispatch(note.editor.state.tr.insertText(text, at))
}

describe('saving after an edit', () => {
  it('rewrites the edited paragraph and no other byte', () => {
    const note = load('---\nt: 1\n---\n\n<a id="top"></a>\n\n**bold**\nnext a > b\n\nedit me\n\nwrapped\nlines\n')
    type(note, 'edit me')
    expect(note.save()).toBe(
      '---\nt: 1\n---\n\n<a id="top"></a>\n\n**bold**\nnext a > b\n\nedit me!\n\nwrapped\nlines\n',
    )
  })

  it('writes the edited block with CRLF and adds no final newline', () => {
    const note = load('first\r\n\r\n```js\r\nlet a\r\n```\r\n\r\nlast')
    type(note, 'let a')
    expect(note.save()).toBe('first\r\n\r\n```js\r\nlet a!\r\n```\r\n\r\nlast')
  })

  it('rewrites one list item and keeps the marker and the other items', () => {
    const note = load('*  one a > b\n*  two\n*  three\n   wrapped\n')
    type(note, 'two')
    expect(note.save()).toBe('*  one a > b\n*  two!\n*  three\n   wrapped\n')
  })

  it('keeps nested items when their parent item is edited', () => {
    const note = load('- parent\n    * child a > b\n- next\n')
    type(note, 'parent')
    expect(note.save()).toBe('- parent!\n    * child a > b\n- next\n')
  })

  it('rewrites one nested item', () => {
    const note = load('1. a > b\n   - child\n   - other x > y\n')
    type(note, 'child')
    expect(note.save()).toBe('1. a > b\n   - child!\n   - other x > y\n')
  })

  it('rewrites one nested item when an outer item follows without a blank line', () => {
    const note = load('*  parent\n    *  child a > b\n    *  edit\n*  next a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('*  parent\n    *  child a > b\n    *  edit!\n*  next a > b\n')
  })

  it('rewrites an item that has a paragraph after its nested list', () => {
    const note = load('1. edit\n   - child a > b\n\n   after a > b\n2. next a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('1. edit!\n   - child a > b\n\n   after a > b\n2. next a > b\n')
  })

  it('rewrites one item of a list that mixes tasks and bullets', () => {
    const note = load('*  [ ] task a > b\n*  edit\n*  [ ] last a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('*  [ ] task a > b\n*  edit!\n*  [ ] last a > b\n')
  })

  it('rewrites one item of a nested list that mixes tasks and bullets', () => {
    // Task first: with a bullet first, the editor invents an empty task before it.
    const note = load('- parent\n  *  [ ] edit\n  *  plain a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('- parent\n  *  [ ] edit!\n  *  plain a > b\n')
  })

  it('does not take a PowerShell type accessor for a link definition', () => {
    const code = "```ps\n[Environment]::GetEnvironmentVariable('Path', 'User')\n```\n"
    const note = load(`# a > b\n\n${code}\nedit\n`)
    type(note, 'edit')
    expect(note.save()).toBe(`# a > b\n\n${code}\nedit!\n`)
  })

  it('refuses to save an edit to a note whose blocks it cannot place', () => {
    const content = 'a <title> b\n\nlast paragraph\n'
    const note = load(content)
    expect(note.save()).toBe(content)
    type(note, 'a')
    expect(() => note.save()).toThrow('Source only')
  })

  it('does not repeat a quoted list inside an edited item', () => {
    const note = load('- item\n\n  > - quoted\n- other a > b\n')
    type(note, 'item')
    expect(note.save()).toBe('- item!\n\n  > - quoted\n- other a > b\n')
  })

  it('keeps a space after a marker whose text starts on the next line', () => {
    const note = load('-\n  text\n- other a > b\n')
    type(note, 'text')
    expect(note.save()).toBe('- text!\n- other a > b\n')
  })

  it('keeps the checkbox of an edited task', () => {
    const note = load('- [x] done\n- [ ] todo a > b\n')
    type(note, 'done')
    expect(note.save()).toBe('- [x] done!\n- [ ] todo a > b\n')
  })

  it('survives the caret visiting a line with a link before another block is edited', () => {
    const note = load('see [docs](https://example.com) now\n\nother\n')
    note.editor.view.dom.dispatchEvent(new FocusEvent('focus'))
    note.editor.commands.setTextSelection(2)
    type(note, 'other')
    note.editor.commands.setTextSelection(note.editor.state.doc.content.size - 1)
    expect(note.save()).toBe('see [docs](https://example.com) now\n\nother!\n')
  })
})

describe('saving an unchanged note', () => {
  it('returns the original bytes, even where a plain round trip would not', () => {
    const content =
      '---\ntitle: x\n---\n\n<a id="top"></a>\n\n**bold**\nnext a > b\n\n* one\n* two\n\n[ref]: https://example.com\n'
    const note = load(content)
    expect(note.save()).toBe(content)
  })

  it('keeps CRLF line endings and a missing final newline', () => {
    const content = '# Title\r\n\r\nwrapped\r\nparagraph\r\n\r\nlast'
    expect(load(content).save()).toBe(content)
  })
})
