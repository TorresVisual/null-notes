import { Extension } from '@tiptap/core'

// The HTML parser reads everything after an unclosed one of these as the
// element's own text, so a bare `<title>` in prose swallowed the rest of the note.
const SWALLOWING = /<(title|textarea|style|script|iframe|xmp|noscript|noembed|noframes|plaintext)\b/gi

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' }

function neutralise(html: string): string {
  // A tag only named in a comment swallows nothing.
  const live = html.replace(/<!--[\s\S]*?(-->|$)/g, '')
  const unclosed = Array.from(live.matchAll(SWALLOWING)).some(
    (open) => !new RegExp(`</${open[1]}\\s*>`, 'i').test(live.slice(open.index)),
  )
  return unclosed ? html.replace(/[&<>]/g, (char) => ENTITIES[char] ?? char) : html
}

type Rule = (tokens: { content: string }[], index: number) => string

export const BareTags = Extension.create({
  name: 'bareTags',
  addStorage() {
    return {
      markdown: {
        parse: {
          setup(md: { renderer: { rules: Record<string, Rule> } }) {
            const rule: Rule = (tokens, index) => neutralise(tokens[index]?.content ?? '')
            md.renderer.rules['html_inline'] = rule
            md.renderer.rules['html_block'] = rule
          },
        },
      },
    }
  },
})
