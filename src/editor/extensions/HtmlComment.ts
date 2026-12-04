import { Node } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const COMMENT_NODE = 8

interface HtmlCommentAttrs {
  text: string
}

const PROVENANCE: Record<string, string> = { lecturer: 'lecturer', me: 'personal', ai: 'ai' }

// `<!--src:lecturer|me|ai-->` above a block says whose words it holds; the
// comment stays a plain block so saving needs no special case.
function provenanceDecorations(doc: PMNode) {
  const decorations: Decoration[] = []
  doc.forEach((node, offset, index) => {
    if (node.type.name !== 'htmlComment') return
    const source = PROVENANCE[/^\s*src:(\w+)\s*$/.exec(node.attrs.text as string)?.[1] ?? '']
    const next = source ? doc.maybeChild(index + 1) : null
    if (!next) return
    const from = offset + node.nodeSize
    decorations.push(Decoration.node(from, from + next.nodeSize, { 'data-source': source }))
  })
  return DecorationSet.create(doc, decorations)
}

// ProseMirror's DOMParser skips Comment nodes, so a plain `<!-- note -->` in a
// file vanished on the first save. Same remedy as `SrState`: `updateDOM`
// rewrites each top-level comment into an invisible element a normal
// `parseHTML` rule can claim. Only block-level comments are kept; one inside a
// paragraph has no valid place to live and is still dropped.
export const HtmlComment = Node.create({
  name: 'htmlComment',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      text: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="html-comment"]',
        getAttrs: (el) => ({ text: (el as HTMLElement).getAttribute('data-text') ?? '' }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const attrs = HTMLAttributes as HtmlCommentAttrs
    return ['div', { 'data-type': 'html-comment', 'data-text': attrs.text, style: 'display:none', contenteditable: 'false' }]
  },

  addProseMirrorPlugins() {
    return [new Plugin({ props: { decorations: (state) => provenanceDecorations(state.doc) } })]
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: { write: (s: string) => void; ensureNewLine: () => void; closeBlock: (n: unknown) => void },
          node: { attrs: HtmlCommentAttrs },
        ) {
          state.ensureNewLine()
          state.write(`<!--${node.attrs.text}-->`)
          state.closeBlock(node)
        },
        parse: {
          updateDOM(element: HTMLElement) {
            for (const child of Array.from(element.childNodes)) {
              if (child.nodeType !== COMMENT_NODE) continue
              const data = (child as Comment).data
              if (/^\s*sr\s+due=/.test(data)) continue
              const div = document.createElement('div')
              div.setAttribute('data-type', 'html-comment')
              div.setAttribute('data-text', data)
              child.replaceWith(div)
            }
          },
        },
      },
    }
  },
})
