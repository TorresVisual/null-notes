import { OrderedList } from '@tiptap/extension-ordered-list'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { MarkdownSerializerState } from 'prosemirror-markdown'

// tiptap-markdown numbers from `start || 1`, which rewrote a list starting at 0.
export const OrderedListFromZero = OrderedList.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownSerializerState, node: PMNode, parent: PMNode, index: number) {
          const start = (node.attrs['start'] as number | null) ?? 1
          const width = String(start + node.childCount - 1).length
          // Two lists in a row need different delimiters to stay two.
          let before = 0
          while (index > before && parent.child(index - before - 1).type === node.type) before++
          const delimiter = before % 2 ? ') ' : '. '
          state.renderList(node, ' '.repeat(width + 2), (i) => String(start + i).padStart(width) + delimiter)
        },
      },
    }
  },
})
