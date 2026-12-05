import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import { coreExtensions } from './index'
import { openNote } from '../blockSourceHarness'
import { splitAlgorithm } from './AlgorithmBlock'

const source = [
  '```algorithm',
  'for i in 1..n',
  '  swap(a, i, min)',
  '--- trace',
  '{"line":1,"vars":{"i":1}}',
  '{"line":2,"vars":{"i":1}}',
  '```',
].join('\n')

let editor: Editor | null = null
afterEach(() => {
  editor?.destroy()
  editor = null
})

function markdownOf(content: string) {
  editor = new Editor({ element: document.createElement('div'), extensions: coreExtensions, content })
  return (editor.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown()
}

describe('algorithm block', () => {
  it('opens as an algorithmBlock and round-trips through markdown', () => {
    expect(markdownOf(source)).toBe(source)
    const types: string[] = []
    editor!.state.doc.descendants((n) => {
      types.push(n.type.name)
      return true
    })
    expect(types).toContain('algorithmBlock')
  })

  it('keeps its source through clipboard HTML', () => {
    markdownOf(source)
    const { schema, doc } = editor!.state
    const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content)
    const holder = document.createElement('div')
    holder.appendChild(dom)
    const back = DOMParser.fromSchema(schema).parse(holder)
    expect(back.firstChild?.attrs.source).toBe(doc.firstChild?.attrs.source)
    expect(back.firstChild?.attrs.source).toContain('--- trace')
  })

  it('splits pseudocode from trace', () => {
    expect(splitAlgorithm(source.split('\n').slice(1, -1).join('\n'))).toEqual({
      code: 'for i in 1..n\n  swap(a, i, min)',
      trace: '{"line":1,"vars":{"i":1}}\n{"line":2,"vars":{"i":1}}',
    })
    expect(splitAlgorithm('x')).toEqual({ code: 'x', trace: '' })
  })

  it('is written back byte for byte when a paragraph beside it is edited', () => {
    const note = `Intro\n\n${source}\n\nOutro\n`
    const open = openNote(note)
    open.editor.commands.insertContentAt(6, 'X')
    expect(open.save()).toBe(note.replace('Intro', 'IntroX'))
  })
})
