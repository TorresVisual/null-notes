import { afterEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { EditorContent, useEditor } from '@tiptap/react'
import { graphSource, parseGraphSpec } from '../../lib/graphTraces'
import { parseTreeSpec, treeSource } from '../../lib/treeTraces'
import { dpSource, parseDpSpec } from '../../lib/dpTraces'
import { Editor } from '@tiptap/core'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import { coreExtensions } from './index'
import { openNote } from '../blockSourceHarness'
import { splitAlgorithm } from './AlgorithmBlock'
import { NoteContext } from './NoteContext'
import { api } from '../../lib/tauri'
import { useNotesStore } from '../../store/notes'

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

function Harness({ content, onReady }: { content: string; onReady: (e: Editor) => void }) {
  const ed = useEditor({ extensions: coreExtensions, content })
  useEffect(() => {
    if (ed) onReady(ed)
  }, [ed, onReady])
  return <EditorContent editor={ed} />
}

describe('algorithm block graph editing', () => {
  it('rebuilds the trace when the edges are edited in the block', async () => {
    const md = ['```algorithm', graphSource({ algo: 'bfs', start: 'A', edges: 'A-B' }), '```'].join('\n')
    let ed: Editor | null = null
    render(<Harness content={md} onReady={(e) => (ed = e)} />)
    const input = await screen.findByLabelText('Graph edges')
    fireEvent.change(input, { target: { value: 'A-B, B-C' } })
    fireEvent.blur(input)
    await waitFor(() => {
      const src = (ed as Editor | null)?.state.doc.firstChild?.attrs.source as string
      expect(parseGraphSpec(splitAlgorithm(src).trace)?.edges).toBe('A-B, B-C')
      expect(src).toContain('"visited":[1,1,1]')
    })
  })

  it('keeps the trace and shows the reason when the edges do not parse', async () => {
    const md = ['```algorithm', graphSource({ algo: 'bfs', start: 'A', edges: 'A-B' }), '```'].join('\n')
    render(<Harness content={md} onReady={() => {}} />)
    const input = await screen.findByLabelText('Graph edges')
    fireEvent.change(input, { target: { value: 'A-B:-1' } })
    fireEvent.blur(input)
    expect((await screen.findByRole('alert')).textContent).toContain('weight')
  })
})

describe('algorithm block tree editing', () => {
  it('rebuilds the trace when the key is edited and draws the tree', async () => {
    const md = ['```algorithm', treeSource({ op: 'insert', keys: '5 3', arg: '8' }), '```'].join('\n')
    let ed: Editor | null = null
    const { container } = render(<Harness content={md} onReady={(e) => (ed = e)} />)
    expect(container.querySelector('.trace-player-tree')).not.toBeNull()
    const input = await screen.findByLabelText('Key')
    fireEvent.change(input, { target: { value: '9' } })
    fireEvent.blur(input)
    await waitFor(() => {
      const src = (ed as Editor | null)?.state.doc.firstChild?.attrs.source as string
      expect(parseTreeSpec(splitAlgorithm(src).trace)?.arg).toBe('9')
    })
  })

  it('shows the reason when the key is not a number', async () => {
    const md = ['```algorithm', treeSource({ op: 'insert', keys: '5 3', arg: '8' }), '```'].join('\n')
    render(<Harness content={md} onReady={() => {}} />)
    const input = await screen.findByLabelText('Key')
    fireEvent.change(input, { target: { value: 'x' } })
    fireEvent.blur(input)
    expect((await screen.findByRole('alert')).textContent).toContain('whole number')
  })
})

describe('algorithm block table editing', () => {
  const md = ['```algorithm', dpSource({ algo: 'lcs', a: 'AB', b: 'AB' }), '```'].join('\n')

  it('draws the table and rebuilds the trace when a string is edited', async () => {
    let ed: Editor | null = null
    const { container } = render(<Harness content={md} onReady={(e) => (ed = e)} />)
    expect(container.querySelector('.trace-player-table')).not.toBeNull()
    const input = await screen.findByLabelText('Second string')
    fireEvent.change(input, { target: { value: 'BA' } })
    fireEvent.blur(input)
    await waitFor(() => {
      const src = (ed as Editor | null)?.state.doc.firstChild?.attrs.source as string
      expect(parseDpSpec(splitAlgorithm(src).trace)?.b).toBe('BA')
    })
  })

  it('shows the reason when the table would be too large', async () => {
    render(<Harness content={md} onReady={() => {}} />)
    const input = await screen.findByLabelText('First string')
    fireEvent.change(input, { target: { value: 'A'.repeat(1000) } })
    fireEvent.blur(input)
    expect((await screen.findByRole('alert')).textContent).toContain('too large')
  })
})


describe('algorithm block AI trace draft', () => {
  const pseudocode = 'bubble(A)\n  for i = 1 to n-1\n    tausche'
  const draft = {
    program: 'proc bubble(A):\n    for i = 1 to len(A) - 1:  # 2\n        if A[i] > A[i + 1]:  # 3\n            swap(A, i, i + 1)  # 3',
    entry: 'bubble(A)',
    input: { A: [3, 2, 1] },
    checks: [{ kind: 'permutation', var: 'A' }],
  }

  function mount(answer: unknown) {
    useNotesStore.setState({
      courses: [{ path: '/ws/AuD', name: 'AuD', language: 'de', codeLanguage: 'pseudocode', ai: false, lectures: [] }],
    })
    vi.spyOn(api.course, 'draftTrace').mockResolvedValue(answer)
    let ed: Editor | null = null
    const extensions = [
      ...coreExtensions.filter((e) => e.name !== 'noteContext'),
      NoteContext.configure({ notePath: '/ws/AuD/L1.md' }),
    ]
    function H() {
      const e = useEditor({ extensions, content: ['```algorithm', pseudocode, '```'].join('\n') })
      useEffect(() => {
        ed = e
      }, [e])
      return <EditorContent editor={e} />
    }
    render(<H />)
    return () => ed?.state.doc.firstChild?.attrs.source as string
  }

  it('stores an approved draft as trace data in the block', async () => {
    const source = mount(draft)
    fireEvent.click(await screen.findByText('Draft trace with AI'))
    fireEvent.click(await screen.findByText('Approve trace'))
    await waitFor(() => {
      const { code, trace } = splitAlgorithm(source())
      expect(code).toBe(pseudocode)
      expect(trace).toContain('"line":3')
    })
  })

  it('does not offer a draft that fails its invariants', async () => {
    const source = mount({ ...draft, checks: [{ kind: 'sorted', var: 'A' }] })
    fireEvent.click(await screen.findByText('Draft trace with AI'))
    expect((await screen.findByRole('alert')).textContent).toContain('A is not sorted at the end')
    expect(screen.queryByText('Approve trace')).toBeNull()
    expect(source()).toBe(pseudocode)
  })
})
