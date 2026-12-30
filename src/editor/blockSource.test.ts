import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Node as PMNode } from '@tiptap/pm/model'
import { childrenOf } from './blockMap'
import { openNote, type OpenNote } from './blockSourceHarness'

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

  it('saves a draft note block by block, keeping its status and every other block', () => {
    const note = load('---\nstatus: draft\nlecture: 3\n---\n\nAI text\n\n*lecturer*   text\n')
    type(note, 'AI text')
    expect(note.save()).toBe(
      '---\nstatus: draft\nlecture: 3\n---\n\nAI text!\n\n*lecturer*   text\n',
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

  it('gives nothing to write for an edit to a note whose blocks cannot be matched', () => {
    // An HTML wrapper around more blocks than the saver searches stays unmatched.
    const content = `<div class="x">\n\n${'p\n\n'.repeat(101)}</div>\n`
    const note = load(content)
    expect(note.mapped).toBe(false)
    expect(note.save()).toBe(content)
    type(note, 'p')
    expect(note.save()).toBeNull()
  })

  it('does not repeat a quoted list inside an edited item', () => {
    const note = load('- item\n\n  > - quoted\n- other a > b\n')
    type(note, 'item')
    expect(note.save()).toBe('- item!\n\n  > - quoted\n- other a > b\n')
  })

  it('keeps a marker alone on its line when the text below it changes', () => {
    const note = load('-\n  text\n- other a > b\n')
    type(note, 'text')
    expect(note.save()).toBe('-\n  text!\n- other a > b\n')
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

function positionAfter(note: OpenNote, text: string): number {
  let at: number | null = null
  note.editor.state.doc.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? '').indexOf(text) : -1
    if (at === null && index !== -1) at = pos + index + text.length
  })
  if (at === null) throw new Error(`"${text}" is not in the document`)
  return at
}

/** Enter straight after `after`, then types `typed` on the new line. */
function enter(note: OpenNote, after: string, typed: string, item?: 'listItem' | 'taskItem') {
  note.editor.commands.setTextSelection(positionAfter(note, after))
  if (item) note.editor.commands.splitListItem(item)
  else note.editor.commands.splitBlock()
  if (typed) note.editor.commands.insertContent(typed)
}

/** The innermost block of `type` containing `text`. */
function blockWith(note: OpenNote, text: string, type: string) {
  const found: { pos: number; node: PMNode }[] = []
  note.editor.state.doc.descendants((node, pos) => {
    if (node.type.name === type && node.textContent.includes(text)) found.push({ pos, node })
  })
  const last = found.at(-1)
  if (!last) throw new Error(`no ${type} contains "${text}"`)
  return last
}

function remove(note: OpenNote, text: string, type = 'paragraph') {
  const { pos, node } = blockWith(note, text, type)
  note.editor.view.dispatch(note.editor.state.tr.delete(pos, pos + node.nodeSize))
}

function moveBefore(note: OpenNote, text: string, target: string, type = 'paragraph', targetType = type) {
  const moved = blockWith(note, text, type)
  const to = blockWith(note, target, targetType).pos
  const tr = note.editor.state.tr.delete(moved.pos, moved.pos + moved.node.nodeSize)
  note.editor.view.dispatch(tr.insert(tr.mapping.map(to), moved.node))
}

describe('saving where there was no block', () => {
  it('saves a second empty paragraph in an empty note', () => {
    const note = load('')
    note.editor.commands.splitBlock()
    expect(note.save()).not.toBeNull()
  })

  it('saves a list typed into a note that only has frontmatter', () => {
    const note = load('---\nt: 1\n---\n')
    note.editor.commands.setContent('- milk')
    expect(note.save()).toContain('- milk')
  })

  it('saves text typed into an empty list item', () => {
    const note = load('- one\n-\n- two\n')
    let at = -1
    note.editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'paragraph' && node.content.size === 0 && at < 0) at = pos + 1
    })
    expect(at).toBeGreaterThanOrEqual(0)
    note.editor.view.dispatch(note.editor.state.tr.insertText('new', at))
    expect(note.save()).toBe('- one\n- new\n- two\n')
  })
})

describe('a note ending in a list', () => {
  // The editor keeps an empty paragraph after it that the source does not have.
  it('compares each block about once per save, not every pair', () => {
    const source = `edit me\n\n${Array.from({ length: 100 }, (_, i) => `para ${i}\n\n`).join('')}- last\n`
    const note = load(source)
    type(note, 'edit me')
    // Every comparison of two blocks looks one up in the set of read nodes.
    const lookups = vi.spyOn(Set.prototype, 'has')
    const saved = note.save()
    const compared = lookups.mock.calls.length
    lookups.mockRestore()
    expect(saved).toBe(source.replace('edit me', 'edit me!'))
    expect(compared).toBeLessThan(2000)
  })
})

describe('Enter in a list', () => {
  it('adds one item with the marker of the others and leaves them as written', () => {
    const note = load('*  one a > b\n*  two\n*  three a > b\n')
    enter(note, 'two', 'new', 'listItem')
    expect(note.save()).toBe('*  one a > b\n*  two\n*  new\n*  three a > b\n')
  })

  it('keeps a blank line between the items of a loose list', () => {
    const note = load('- one a > b\n\n- two\n\n- three a > b\n')
    enter(note, 'two', 'new', 'listItem')
    expect(note.save()).toBe('- one a > b\n\n- two\n\n- new\n\n- three a > b\n')
  })

  it('numbers a new item and renumbers the ones after it', () => {
    const note = load('1. one a > b\n2. two\n3. three a > b\n')
    enter(note, 'two', 'new', 'listItem')
    expect(note.save()).toBe('1. one a > b\n2. two\n3. new\n4. three a > b\n')
  })

  it('repeats the number in a list that numbers every item the same', () => {
    const note = load('1. one a > b\n1. two\n')
    enter(note, 'two', 'new', 'listItem')
    expect(note.save()).toBe('1. one a > b\n1. two\n1. new\n')
  })

  it('adds an unchecked task', () => {
    const note = load('- [x] one a > b\n- [ ] two a > b\n')
    enter(note, 'one a > b', 'new', 'taskItem')
    expect(note.save()).toBe('- [x] one a > b\n- [ ] new\n- [ ] two a > b\n')
  })

  it('keeps nested items when the item above them is split', () => {
    const note = load('- one,two\n    * child a > b\n- next a > b\n')
    enter(note, 'one,', '', 'listItem')
    expect(note.save()).toBe('- one,\n- two\n    * child a > b\n- next a > b\n')
  })
})

describe('numbers after a list changes', () => {
  it('move the lines of an item whose number grows a digit', () => {
    const note = load('8. one\n9. two\n   more a > b\n')
    enter(note, 'one', 'new', 'listItem')
    expect(note.save()).toBe('8. one\n9. new\n10. two\n    more a > b\n')
  })

  it('follow along in a nested list', () => {
    const note = load('- parent a > b\n  1. one\n  2. two a > b\n')
    enter(note, 'one', 'new', 'listItem')
    expect(note.save()).toBe('- parent a > b\n  1. one\n  2. new\n  3. two a > b\n')
  })

  it('count on from a start other than one', () => {
    const note = load('5. one\n6. gone\n7. two a > b\n')
    remove(note, 'gone', 'listItem')
    expect(note.save()).toBe('5. one\n6. two a > b\n')
  })

  it('stay as written where the list counts by no rule', () => {
    const note = load('1. one\n3. gone\n7. two a > b\n')
    remove(note, 'gone', 'listItem')
    expect(note.save()).toBe('1. one\n7. two a > b\n')
  })

  it('keep leading zeros that still count right', () => {
    const note = load('01. one\n02. edit\n03. two a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('01. one\n02. edit!\n03. two a > b\n')
  })
})

describe('editing after a nested list', () => {
  it('rewrites only the paragraph', () => {
    const note = load('1. head a > b\n   - child a > b\n\n   edit\n2. next a > b\n')
    type(note, 'edit')
    expect(note.save()).toBe('1. head a > b\n   - child a > b\n\n   edit!\n2. next a > b\n')
  })
})

describe('appending at the end', () => {
  it.each([
    ['a final newline', 'a > b\n\nlast\n', 'a > b\n\nlast\n\nnew\n'],
    ['no final newline', 'a > b\n\nlast', 'a > b\n\nlast\n\nnew'],
    ['CRLF', 'a > b\r\n\r\nlast\r\n', 'a > b\r\n\r\nlast\r\n\r\nnew\r\n'],
    ['trailing blank lines', 'last\n\n\n', 'last\n\nnew\n\n\n'],
    ['a closing definition', 'last\n\n[ref]: https://e.com\n', 'last\n\nnew\n\n[ref]: https://e.com\n'],
  ])('keeps the other bytes with %s', (_, content, expected) => {
    const note = load(content)
    enter(note, 'last', 'new')
    expect(note.save()).toBe(expected)
  })

  it('writes nothing for the empty line alone', () => {
    const note = load('a > b\n\nlast\n')
    enter(note, 'last', '')
    expect(note.save()).toBe('a > b\n\nlast\n')
  })
})

describe('deleting a block', () => {
  it('keeps two paragraphs apart that only a heading separated', () => {
    const note = load('a > b\n# head\nc > d\n')
    remove(note, 'head', 'heading')
    expect(note.save()).toBe('a > b\n\nc > d\n')
  })

  it('keeps two lists apart', () => {
    const note = load('- one\n\nbetween\n\n- two\n')
    remove(note, 'between')
    const saved = note.save()
    expect(saved).toBe('- one\n\n<!-- -->\n\n- two\n')
    const lists = childrenOf(load(String(saved)).editor.state.doc).filter((n) => n.type.name === 'bulletList')
    expect(lists).toHaveLength(2)
  })

  it('keeps the blank lines on both sides', () => {
    const note = load('a > b\n\ngone\n\nc > d\n')
    remove(note, 'gone')
    expect(note.save()).toBe('a > b\n\n\nc > d\n')
  })

  it('takes only the lines of a block without text', () => {
    const note = load('a > b\n\n---\n\nc > d\n')
    const rule = blockWith(note, '', 'horizontalRule')
    note.editor.view.dispatch(note.editor.state.tr.delete(rule.pos, rule.pos + rule.node.nodeSize))
    expect(note.save()).toBe('a > b\n\n\nc > d\n')
  })

  it('adds no blank line when the last block goes', () => {
    const note = load('a > b\n\ngone\n')
    remove(note, 'gone')
    expect(note.save()).toBe('a > b\n')
  })

  it('renumbers the items that remain', () => {
    const note = load('1. gone\n2. two a > b\n3. three a > b\n')
    remove(note, 'gone', 'listItem')
    expect(note.save()).toBe('1. two a > b\n2. three a > b\n')
  })

  it('keeps a link definition that stood in a deleted item', () => {
    const note = load('- gone\n\n  [ref]: https://e.com\n- see [ref]\n')
    remove(note, 'gone', 'listItem')
    expect(note.save()).toBe('- see [ref]\n\n[ref]: https://e.com\n')
  })
})

describe('moving a block', () => {
  it('moves its bytes as written', () => {
    const note = load('first > b\n\nwrapped\nline a > b\n\nlast > one\n')
    moveBefore(note, 'last', 'first')
    expect(note.save()).toBe('last > one\n\nfirst > b\n\nwrapped\nline a > b\n')
  })

  it('moves a list item as written', () => {
    const note = load('*  one a > b\n*  two a > b\n*  three a > b\n')
    moveBefore(note, 'three', 'one', 'listItem')
    expect(note.save()).toBe('*  three a > b\n*  one a > b\n*  two a > b\n')
  })

  it('renumbers a list from its start when an item moves to the top', () => {
    const note = load('1. one a > b\n2. two a > b\n3. three a > b\n')
    moveBefore(note, 'three', 'one', 'listItem')
    expect(note.save()).toBe('1. three a > b\n2. one a > b\n3. two a > b\n')
  })
})

describe('a link definition inside an edited block', () => {
  it('stays in its list item', () => {
    const note = load('- see [ref]\n\n  [ref]: https://e.com\n- other [ref]\n')
    type(note, 'see')
    expect(note.save()).toBe('- see! [ref](https://e.com)\n\n  [ref]: https://e.com\n- other [ref]\n')
  })

  it('survives a rewritten quote', () => {
    const note = load('> edit\n>\n> [ref]: https://e.com\n\nother [ref]\n')
    type(note, 'edit')
    expect(note.save()).toBe('> edit!\n\nother [ref]\n\n[ref]: https://e.com\n')
  })
})

describe('the caret on a line with a link', () => {
  it('writes nothing while the link shows its source', () => {
    const content = 'a > b [docs](https://e.com)\nwrapped\n'
    const note = load(content)
    note.editor.view.dom.dispatchEvent(new FocusEvent('focus'))
    note.editor.commands.setTextSelection(2)
    expect(note.editor.state.doc.textContent).toContain('[docs](https://e.com)')
    expect(note.save()).toBe(content)
  })
})

/** The saved note reads back as the document the editor holds, separators aside. */
function expectSameOnReopening(note: OpenNote) {
  const shape = (of: OpenNote) =>
    childrenOf(of.editor.state.doc)
      .filter((node) => node.type.name !== 'htmlComment' && !(node.type.name === 'paragraph' && !node.childCount))
      .map((node) => node.toJSON() as unknown)
  expect(shape(load(String(note.save())))).toEqual(shape(note))
}

describe('changing the kind of a list', () => {
  it.each([
    ['bullets to numbers', '- a > b\n- c\n', 'toggleOrderedList', '1. a > b\n2. c\n'],
    ['numbers to bullets', '1. a > b\n2. c\n', 'toggleBulletList', '- a > b\n- c\n'],
    ['tasks to numbers', '- [ ] a\n- [x] c\n', 'toggleOrderedList', '1. a\n2. c\n'],
    ['bullets to tasks', '* a > b\n* c\n', 'toggleTaskList', '* [ ] a > b\n* [ ] c\n'],
  ] as const)('saves %s', (_, content, command, expected) => {
    const note = load(content)
    note.editor.commands.setTextSelection({ from: positionAfter(note, 'a'), to: positionAfter(note, 'c') })
    note.editor.commands[command]()
    expect(note.save()).toBe(expected)
  })
})

describe('blocks that Markdown would join', () => {
  it.each([
    ['indented code after a list', '- item\n\ntext\n\n    code\n', '- item\n\n<!-- -->\n\n    code\n'],
    ['two indented code blocks', '    one\n\ntext\n\n    two\n', '    one\n\n<!-- -->\n\n    two\n'],
    ['an indented list after a list', '1. a\n\ntext\n\n   - sub\n', '1. a\n\n<!-- -->\n\n   - sub\n'],
    ['a task list after a bullet list', '- a\n\ntext\n\n- [ ] b\n', '- a\n\n<!-- -->\n\n- [ ] b\n'],
  ])('stay apart: %s', (_, content, expected) => {
    const note = load(content)
    remove(note, 'text')
    expect(note.save()).toBe(expected)
    expectSameOnReopening(note)
  })

  it('stay apart when indented code is moved below a list', () => {
    const note = load('    code\n\ntext\n\n- a\n\nend\n')
    moveBefore(note, 'code', 'end', 'codeBlock', 'paragraph')
    expectSameOnReopening(note)
  })

  it('need no separator where the markers already differ', () => {
    const note = load('- a\n* b\n')
    enter(note, 'a', 'n', 'listItem')
    expect(note.save()).toBe('- a\n- n\n* b\n')
  })

  it('need no separator between the halves of one mixed list', () => {
    const note = load('- [ ] task\n- plain\n')
    enter(note, 'task', 'new', 'taskItem')
    expect(note.save()).toBe('- [ ] task\n- [ ] new\n- plain\n')
  })
})

describe('a block the source never closed', () => {
  const OPEN = '```\nunclosed\n'

  it('is closed when text follows it', () => {
    const note = load(`a > b\n\n${OPEN}`)
    note.editor.commands.insertContentAt(note.editor.state.doc.content.size, '<p>x</p>')
    expect(note.save()).toBe(`a > b\n\n${OPEN}\`\`\`\n\nx\n`)
  })

  it('is closed when it moves up', () => {
    const note = load(`a > b\n\n${OPEN}`)
    moveBefore(note, 'unclosed', 'a > b', 'codeBlock', 'paragraph')
    expect(note.save()).toBe(`${OPEN}\`\`\`\n\na > b\n`)
  })

  it('is closed before a rescued definition', () => {
    const note = load(`> q\n>\n> [r]: u\n\nsee [r]\n\n${OPEN}`)
    type(note, 'q')
    expect(note.save()).toBe(`> q!\n\nsee [r]\n\n${OPEN}\`\`\`\n\n[r]: u\n`)
  })

  it('is saved with the blank lines it holds', () => {
    const note = load(`a > b\n\nedit\n\n${OPEN}\n\n`)
    type(note, 'edit')
    expect(note.save()).toBe(`a > b\n\nedit!\n\n${OPEN}\n\n`)
  })

  // The fence holds the blank line that ends its item.
  it('stays as written when a nested item beside it changes', () => {
    const note = load('- outer a > b\n  - edit\n\n  ```\n  unclosed\n\n- next\n')
    type(note, 'edit')
    expect(note.save()).toBe('- outer a > b\n  - edit!\n\n  ```\n  unclosed\n\n- next\n')
  })
})

describe('a list indented with tabs', () => {
  const LIST = '- a\n\t- b\n\t\t- c\n\t- d\n'

  it.each([
    ['a', '- a!\n\t- b\n\t\t- c\n\t- d\n'],
    // The edited line may swap its tabs for spaces; the others keep theirs.
    ['c', '- a\n\t- b\n        - c!\n\t- d\n'],
  ])('rewrites only the item holding %s', (text, expected) => {
    const note = load(LIST)
    type(note, text)
    expect(note.save()).toBe(expected)
    expectSameOnReopening(note)
  })
})

describe('an edited table', () => {
  it.each([
    ['at the end', 'x\n\n| a |\n| --- |\n| 1 |\n', 'x\n\n| a |\n| --- |\n| 1! |\n'],
    ['before text, with CRLF', '| a |\r\n| --- |\r\n| 1 |\r\n\r\nz\r\n', '| a |\r\n| --- |\r\n| 1! |\r\n\r\nz\r\n'],
  ])('gains no blank line %s', (_, content, expected) => {
    const note = load(content)
    type(note, '1')
    expect(note.save()).toBe(expected)
  })
})

describe('an HTML block as the app writes it', () => {
  const TOGGLE = '<details>\n<summary>s</summary>\n\ninside\n\n</details>'
  const BOX = '<div align="center">\n\ninside\n\n</div>'

  it.each([
    ['a toggle', TOGGLE],
    ['an aligned box', BOX],
  ])('leaves %s as written when another block changes', (_, block) => {
    const note = load(`${block}\n\nedit\n`)
    type(note, 'edit')
    expect(note.save()).toBe(`${block}\n\nedit!\n`)
  })

  it.each([
    ['a toggle', TOGGLE],
    ['an aligned box', BOX],
  ])('writes %s once when its text changes', (_, block) => {
    const note = load(`${block}\n\nafter\n`)
    type(note, 'inside')
    expect(note.save()).toBe(`${block.replace('inside', 'inside!')}\n\nafter\n`)
  })
})

describe('an edit beside formatting that the editor used to lose', () => {
  it.each([
    ['a link around inline code', '[`code`](https://e.com) edit\n'],
    ['bold around inline code', '**bold `code` more** edit\n'],
    ['italic around inline code', '*a `code` b* edit\n'],
  ])('keeps %s', (_, content) => {
    const note = load(content)
    type(note, 'edit')
    expect(note.save()).toBe(content.replace('edit', 'edit!'))
  })

  it('keeps a list that starts at 0', () => {
    const note = load('0. edit\n1. one\n')
    type(note, 'edit')
    expect(note.save()).toBe('0. edit!\n1. one\n')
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
