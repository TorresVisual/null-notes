import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TracePlayer } from '../../components/TracePlayer'
import { parseFrames, parseLineMap } from '../../lib/tracePlayer'
import { checkTrace, parseChecks } from '../../lib/traceInvariants'
import { GRAPH_ALGOS, graphSource, parseGraph, parseGraphSpec } from '../../lib/graphTraces'
import type { GraphAlgo, GraphSpec } from '../../lib/graphTraces'
import { TREE_OPS, parseTreeSpec, takesKey, treeSource } from '../../lib/treeTraces'
import type { TreeOp, TreeSpec } from '../../lib/treeTraces'
import { DP_ALGOS, dpSource, parseDpSpec } from '../../lib/dpTraces'
import type { DpAlgo, DpSpec } from '../../lib/dpTraces'
import { traceFromDraft } from '../../lib/traceDraft'
import { api } from '../../lib/tauri'
import { useNotesStore } from '../../store/notes'
import { useWorkspaceStore } from '../../store/workspace'

const TRACE_MARKER = '--- trace'

export function splitAlgorithm(source: string): { code: string; trace: string } {
  const lines = source.split('\n')
  const at = lines.indexOf(TRACE_MARKER)
  if (at < 0) return { code: source, trace: '' }
  return { code: lines.slice(0, at).join('\n'), trace: lines.slice(at + 1).join('\n') }
}

function GraphControls({ spec, onChange }: { spec: GraphSpec; onChange: (source: string) => void }) {
  const [edges, setEdges] = useState(spec.edges)
  const [start, setStart] = useState(spec.start)
  const [error, setError] = useState('')

  function apply(next: GraphSpec) {
    try {
      onChange(graphSource(next))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="algorithm-block-graph">
      <select
        aria-label="Algorithm"
        value={spec.algo}
        onChange={(e) => apply({ ...spec, edges, start, algo: e.target.value as GraphAlgo })}
      >
        {GRAPH_ALGOS.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <input
        aria-label="Start node"
        value={start}
        size={4}
        onChange={(e) => setStart(e.target.value)}
        onBlur={() => apply({ ...spec, edges, start })}
      />
      <input
        aria-label="Graph edges"
        value={edges}
        placeholder="A-B:2, B-C, D"
        onChange={(e) => setEdges(e.target.value)}
        onBlur={() => apply({ ...spec, edges, start })}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') apply({ ...spec, edges, start })
        }}
      />
      {error && <span role="alert">{error}</span>}
    </div>
  )
}

function TreeControls({ spec, onChange }: { spec: TreeSpec; onChange: (source: string) => void }) {
  const [keys, setKeys] = useState(spec.keys)
  const [arg, setArg] = useState(spec.arg)
  const [error, setError] = useState('')

  function apply(next: TreeSpec) {
    try {
      onChange(treeSource(next))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const stop = (e: React.KeyboardEvent) => e.stopPropagation()

  return (
    <div className="algorithm-block-graph">
      <select
        aria-label="Operation"
        value={spec.op}
        onChange={(e) => apply({ keys, arg, op: e.target.value as TreeOp })}
      >
        {TREE_OPS.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      {takesKey(spec.op) && (
        <input
          aria-label="Key"
          value={arg}
          size={4}
          onChange={(e) => setArg(e.target.value)}
          onBlur={() => apply({ ...spec, keys, arg })}
          onKeyDown={(e) => {
            stop(e)
            if (e.key === 'Enter') apply({ ...spec, keys, arg })
          }}
        />
      )}
      <input
        aria-label="Tree keys"
        value={keys}
        placeholder="50 30 70 20 40"
        onChange={(e) => setKeys(e.target.value)}
        onBlur={() => apply({ ...spec, keys, arg })}
        onKeyDown={(e) => {
          stop(e)
          if (e.key === 'Enter') apply({ ...spec, keys, arg })
        }}
      />
      {error && <span role="alert">{error}</span>}
    </div>
  )
}

function DpControls({ spec, onChange }: { spec: DpSpec; onChange: (source: string) => void }) {
  const [a, setA] = useState(spec.a)
  const [b, setB] = useState(spec.b)
  const [error, setError] = useState('')
  const lcs = spec.algo === 'lcs'

  function apply(next: DpSpec) {
    try {
      onChange(dpSource(next))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const field = (label: string, value: string, set: (v: string) => void, placeholder: string, size?: number) => (
    <input
      aria-label={label}
      value={value}
      size={size}
      placeholder={placeholder}
      onChange={(e) => set(e.target.value)}
      onBlur={() => apply({ ...spec, a, b })}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') apply({ ...spec, a, b })
      }}
    />
  )

  return (
    <div className="algorithm-block-graph">
      <select aria-label="Algorithm" value={spec.algo} onChange={(e) => apply({ a, b, algo: e.target.value as DpAlgo })}>
        {DP_ALGOS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
      {field(lcs ? 'First string' : 'Items', a, setA, lcs ? 'ABCBDAB' : '2:3, 3:4, 4:5')}
      {field(lcs ? 'Second string' : 'Capacity', b, setB, lcs ? 'BDCABA' : '7', lcs ? undefined : 4)}
      {error && <span role="alert">{error}</span>}
    </div>
  )
}

type DraftState = { status: 'idle' | 'busy' } | { status: 'ready'; trace: string } | { status: 'failed'; problems: string[] }

function DraftControls({ code, notePath, onApprove }: { code: string; notePath: string; onApprove: (trace: string) => void }) {
  const [state, setState] = useState<DraftState>({ status: 'idle' })
  const inCourse = useNotesStore((s) =>
    s.courses.some((c) => notePath.startsWith(c.path + '/') || notePath.startsWith(c.path + '\\')),
  )
  const frames = useMemo(() => (state.status === 'ready' ? parseFrames(state.trace) : []), [state])
  if (!inCourse || !code.trim()) return null

  async function draft() {
    setState({ status: 'busy' })
    try {
      const answer = await api.course.draftTrace(useWorkspaceStore.getState().path ?? '', notePath, code)
      const result = traceFromDraft(answer, code)
      setState(result.ok ? { status: 'ready', trace: result.trace } : { status: 'failed', problems: result.problems })
    } catch (e) {
      setState({ status: 'failed', problems: [e instanceof Error ? e.message : String(e)] })
    }
  }

  return (
    <div className="algorithm-block-graph">
      {state.status === 'ready' ? (
        <>
          <TracePlayer code={code} frames={frames} map={{}} />
          <button type="button" onClick={() => onApprove(state.trace)}>
            Approve trace
          </button>
          <button type="button" onClick={() => setState({ status: 'idle' })}>
            Discard
          </button>
        </>
      ) : (
        <button type="button" disabled={state.status === 'busy'} onClick={() => void draft()}>
          {state.status === 'busy' ? 'Drafting...' : 'Draft trace with AI'}
        </button>
      )}
      {state.status === 'failed' && (
        <div className="algorithm-block-problems" role="alert">
          The draft was not offered:
          <ul>
            {state.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function AlgorithmView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  const source = node.attrs.source as string
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(source)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const notePath: string = editor.storage.noteContext.notePath
  const inCourse = useNotesStore((s) => s.courses.some((c) => notePath.startsWith(c.path + '/') || notePath.startsWith(c.path + '\\')))
  const { code, trace } = splitAlgorithm(source)
  const frames = useMemo(() => parseFrames(trace), [trace])
  const map = useMemo(() => parseLineMap(trace), [trace])
  const spec = useMemo(() => parseGraphSpec(trace), [trace])
  const treeSpec = useMemo(() => parseTreeSpec(trace), [trace])
  const dpSpec = useMemo(() => parseDpSpec(trace), [trace])
  const graph = useMemo(() => {
    try {
      return spec ? parseGraph(spec.edges) : undefined
    } catch {
      return undefined
    }
  }, [spec])
  const problems = useMemo(
    () => checkTrace(frames, map, code.split('\n').length, parseChecks(trace)),
    [frames, map, code, trace],
  )

  useEffect(() => {
    if (editing) textareaRef.current?.focus()
  }, [editing])

  function open() {
    if (!editor.isEditable) return
    setDraft(source)
    setEditing(true)
  }

  function commit() {
    setEditing(false)
    const next = draft.trim()
    if (next !== source) updateAttributes({ source: next })
  }

  return (
    <NodeViewWrapper className="algorithm-block" spellCheck={false}>
      {editing ? (
        <textarea
          ref={textareaRef}
          className="mermaid-block-editor"
          value={draft}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setDraft(source)
              setEditing(false)
            }
          }}
        />
      ) : frames.length > 0 ? (
        <div className="algorithm-block-preview">
          {problems.length > 0 && (
            <div className="algorithm-block-problems" role="alert">
              This trace failed its checks:
              <ul>
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {spec && editor.isEditable && <GraphControls key={source} spec={spec} onChange={(next) => next !== source && updateAttributes({ source: next })} />}
          {treeSpec && editor.isEditable && (
            <TreeControls key={source} spec={treeSpec} onChange={(next) => next !== source && updateAttributes({ source: next })} />
          )}
          {dpSpec && editor.isEditable && (
            <DpControls key={source} spec={dpSpec} onChange={(next) => next !== source && updateAttributes({ source: next })} />
          )}
          <TracePlayer
            code={code}
            frames={frames}
            map={map}
            graph={graph}
            dp={dpSpec ?? undefined}
            onPredict={
              inCourse
                ? (frame, answer, score) =>
                    void api.course.logPrediction(useWorkspaceStore.getState().path ?? '', notePath, frame, answer, score).catch(() => undefined)
                : undefined
            }
          />
          {editor.isEditable && (
            <button type="button" className="algorithm-block-edit" onClick={open}>
              Edit
            </button>
          )}
        </div>
      ) : (
        <div className="algorithm-block-preview" onClick={open}>
          <pre>{code || 'Click to add pseudocode'}</pre>
          {editor.isEditable && (
            <div onClick={(e) => e.stopPropagation()}>
              <DraftControls
                code={code}
                notePath={editor.storage.noteContext.notePath}
                onApprove={(t) => updateAttributes({ source: `${code}
${TRACE_MARKER}
${t}` })}
              />
            </div>
          )}
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const AlgorithmBlock = Node.create({
  name: 'algorithmBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      source: { default: '', rendered: false },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="algorithm-block"]',
        getAttrs: (el) => ({ source: (el as HTMLElement).getAttribute('data-source') ?? '' }),
      },
    ]
  },

  renderHTML({ node }) {
    return ['div', { 'data-type': 'algorithm-block', 'data-source': node.attrs.source as string, spellcheck: 'false' }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(AlgorithmView)
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: Record<string, unknown>, node: { attrs: { source: string } }) {
          const s = state as {
            write: (str: string) => void
            ensureNewLine: () => void
            closeBlock: (n: unknown) => void
          }
          s.write('```algorithm\n')
          s.write(node.attrs.source)
          s.ensureNewLine()
          s.write('```')
          s.closeBlock(node)
        },
        parse: {
          updateDOM(element: HTMLElement) {
            element.querySelectorAll<HTMLElement>('pre > code.language-algorithm').forEach((code) => {
              const pre = code.parentElement
              if (!pre) return
              const div = document.createElement('div')
              div.setAttribute('data-type', 'algorithm-block')
              div.setAttribute('data-source', code.textContent ?? '')
              pre.replaceWith(div)
            })
          },
        },
      },
    }
  },
})
