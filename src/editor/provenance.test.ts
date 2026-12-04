import { afterEach, describe, expect, it } from 'vitest'
import { openNote, type OpenNote } from './blockSourceHarness'

const NOTE = [
  '<!--src:lecturer-->',
  '',
  'Quicksort is O(n log n) on average.',
  '',
  '<!--src:me-->',
  '',
  'I keep mixing up the pivot choice.',
  '',
  '<!--src:ai-->',
  '',
  '- partition',
  '- recurse',
  '',
  'Unmarked text.',
  '',
].join('\n')

let open: OpenNote | null = null
afterEach(() => open?.editor.destroy())

function sources(note: OpenNote) {
  return Array.from(note.editor.view.dom.children).map((el) => el.getAttribute('data-source'))
}

describe('source provenance markers', () => {
  it('shows lecturer, personal and AI provenance on the block after a marker', () => {
    open = openNote(NOTE)
    const marked = Array.from(open.editor.view.dom.children).filter((el) => el.hasAttribute('data-source'))
    expect(marked.map((el) => [el.getAttribute('data-source'), el.textContent?.slice(0, 9)])).toEqual([
      ['lecturer', 'Quicksort'],
      ['personal', 'I keep mi'],
      ['ai', 'partition'],
    ])
    expect(sources(open).at(-1)).toBeNull()
  })

  it('keeps every marker byte for byte when another block is edited', () => {
    open = openNote(NOTE)
    const { editor } = open
    let target = 0
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === 'Unmarked text.') target = pos + node.nodeSize
    })
    editor.commands.insertContentAt(target, ' Edited.')
    expect(open.save()).toBe(NOTE.replace('Unmarked text.', 'Unmarked text. Edited.'))
  })

  it('keeps the marker when the marked block itself is edited', () => {
    open = openNote(NOTE)
    const { editor } = open
    let target = 0
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text?.startsWith('Quicksort')) target = pos + node.nodeSize
    })
    editor.commands.insertContentAt(target, ' Always.')
    expect(open.save()).toBe(NOTE.replace('average.', 'average. Always.'))
  })
})
