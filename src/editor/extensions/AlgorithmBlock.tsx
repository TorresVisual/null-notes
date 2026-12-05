import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TracePlayer } from '../../components/TracePlayer'
import { parseFrames, parseLineMap } from '../../lib/tracePlayer'
import { checkTrace, parseChecks } from '../../lib/traceInvariants'

const TRACE_MARKER = '--- trace'

export function splitAlgorithm(source: string): { code: string; trace: string } {
  const lines = source.split('\n')
  const at = lines.indexOf(TRACE_MARKER)
  if (at < 0) return { code: source, trace: '' }
  return { code: lines.slice(0, at).join('\n'), trace: lines.slice(at + 1).join('\n') }
}

function AlgorithmView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  const source = node.attrs.source as string
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(source)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { code, trace } = splitAlgorithm(source)
  const frames = useMemo(() => parseFrames(trace), [trace])
  const map = useMemo(() => parseLineMap(trace), [trace])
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
          <TracePlayer code={code} frames={frames} map={map} />
          {editor.isEditable && (
            <button type="button" className="algorithm-block-edit" onClick={open}>
              Edit
            </button>
          )}
        </div>
      ) : (
        <div className="algorithm-block-preview" onClick={open}>
          <pre>{code || 'Click to add pseudocode'}</pre>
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
