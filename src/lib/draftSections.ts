import MarkdownIt from 'markdown-it'
import { splitFrontmatter } from './frontmatter'

const ANCHOR = /^<!--(s\d+)-->\s*$/

export interface DraftSection {
  id: string
  ids: string[]
  text: string
}

function lines(text: string): string[] {
  return text.split(/(?<=\n)/)
}

function hasContent(sectionLines: string[]): boolean {
  return sectionLines.some((l) => l.trim() !== '' && !ANCHOR.test(l.trim()))
}

// A draft's sections are the runs that open with a slide anchor (`<!--s3-->`).
// Anchors stacked with nothing between them (a section citing several slides)
// stay in one section. `head + sections` is always the original text.
export function splitDraft(text: string): { head: string; sections: DraftSection[] } {
  const groups: string[][] = []
  let head = ''
  for (const line of lines(text)) {
    const opens = ANCHOR.test(line.trim())
    const last = groups[groups.length - 1]
    if (opens && (!last || hasContent(last))) groups.push([line])
    else if (last) last.push(line)
    else head += line
  }
  return {
    head,
    sections: groups.map((g) => {
      const ids = g.map((l) => ANCHOR.exec(l.trim())?.[1]).filter((id): id is string => !!id)
      return { id: ids.join(' '), ids, text: g.join('') }
    }),
  }
}

export function joinDraft(head: string, sections: DraftSection[]): string {
  return head + sections.map((s) => s.text).join('')
}

// The reviewed section is put back as the previous version had it, or dropped
// when the previous version had none. The caller keeps the rejected text.
export function rejectSection(current: string, previous: string | null, id: string): string {
  const now = splitDraft(current)
  const index = now.sections.findIndex((s) => s.ids.includes(id))
  if (index < 0) return current
  const before = previous === null ? undefined : splitDraft(previous).sections.find((s) => s.ids.includes(id))
  const sections = [...now.sections]
  if (before) sections[index] = before
  else sections.splice(index, 1)
  return joinDraft(now.head, sections)
}

// A section's anchor and provenance lines, its words, and the blank lines after
// them. Only the words are offered for editing.
function parts(text: string): [string, string, string] {
  const markers = /^(?:(?:<!--(?:s\d+|src:\w+|cut)-->)?[ \t]*\r?\n)*/.exec(text)?.[0] ?? ''
  const rest = text.slice(markers.length)
  const body = rest.trimEnd()
  if (body) return [markers, body, rest.slice(body.length)]
  // No words: the blank lines still separate this section from the next.
  const end = markers.indexOf('\n', markers.trimEnd().length) + 1
  return end ? [markers.slice(0, end), '', text.slice(end)] : [markers, '', rest]
}

// By position: two sections may cite the same slide.
export function sectionBody(current: string, index: number): string {
  const section = splitDraft(current).sections[index]
  return section ? parts(section.text)[1].replace(/\r\n/g, '\n') : ''
}

// The `<!--src:…-->` line above a section's first block.
export function sourceMarker(sectionText: string): string {
  return /<!--src:\w+-->/.exec(parts(sectionText)[0])?.[0] ?? ''
}

function replaceSection(current: string, index: number, change: (text: string) => string): string {
  const { head, sections } = splitDraft(current)
  return joinDraft(
    head,
    sections.map((s, i) => (i === index ? { ...s, text: change(s.text) } : s)),
  )
}

export function editSection(current: string, index: number, body: string): string {
  return replaceSection(current, index, (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const [markers, old, tail] = parts(text)
    const words = body.trimEnd().replace(/\r?\n/g, eol)
    if (!words) return markers + tail
    return markers.replace(/<!--cut-->\r?\n/, '') + words + (old ? '' : eol) + tail
  })
}

const parser = new MarkdownIt({ html: true })
const LISTS = new Set(['bullet_list_open', 'ordered_list_open'])

// What can be cut on its own: a top-level block, or one item of a list. A block
// takes the provenance line above it and the blank lines after it.
export function blocksOf(body: string): { start: number; end: number; text: string }[] {
  const all = body.split('\n')
  // markdown-it knows no `$$` maths; read it as a fence so it stays whole.
  const tokens = parser.parse(body.replace(/^([ \t]*)\$\$[ \t]*$/gm, '$1~~~~~~'), {})
  let marked: number | null = null
  return tokens.flatMap((token) => {
    const item = token.type === 'list_item_open' && token.level === 1
    const top = token.level === 0 && token.nesting >= 0 && !LISTS.has(token.type)
    if (!token.map || !(item || top)) return []
    if (token.type === 'html_block' && token.content.startsWith('<!--')) {
      if (token.content.startsWith('<!--src:')) marked = token.map[0]
      return []
    }
    const start = marked ?? token.map[0]
    marked = null
    let end = token.map[1]
    while (end < all.length && all[end]?.trim() === '') end++
    return [{ start, end, text: all.slice(start, end).join('\n').trimEnd() }]
  })
}

// What the note says about the whole lecture, written after its last section.
const LECTURE_CALLOUT = /> \[!(?:warning\] Slides without usable text|question\] Unclear in the slides)/
const DEFINITION = /^\[[^\]]+\]:/

// `<!--cut-->` under the anchors tells the fidelity check that the student left
// these slides out on purpose (src-tauri/src/ai/fidelity.rs). The lecture's own
// callouts and link definitions are not part of the section and stay.
export function cutSection(current: string, index: number): string {
  const body = sectionBody(current, index)
  const kept = [
    ...blocksOf(body).filter((b) => LECTURE_CALLOUT.test(b.text)).map((b) => b.text),
    ...body.split('\n').filter((l) => DEFINITION.test(l)),
  ].join('\n\n')
  return replaceSection(current, index, (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const [markers, , tail] = parts(text)
    const anchors = markers.split(/(?<=\n)/).filter((l) => ANCHOR.test(l.trim()))
    const rest = kept ? kept.replace(/\n/g, eol) + tail : tail.slice(eol.length)
    return `${anchors.join('')}<!--cut-->${eol}${rest}`
  })
}

export function cutBlock(current: string, index: number, block: number): string {
  const body = sectionBody(current, index)
  const cut = blocksOf(body)[block]
  if (!cut) return current
  const lines = body.split('\n')
  lines.splice(cut.start, cut.end - cut.start)
  const left = lines.join('\n').trimEnd()
  if (blocksOf(left).length === 0) return cutSection(current, index)
  return replaceSection(current, index, (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const [markers, , tail] = parts(text)
    // A provenance line above the first block belongs to it alone.
    const head = block === 0 ? markers.replace(/<!--src:\w+-->\r?\n/g, '') : markers
    return head + left.replace(/\n/g, eol) + tail
  })
}

export function isCut(sectionText: string): boolean {
  return parts(sectionText)[0].includes('<!--cut-->')
}

export function restoreSection(current: string, index: number, text: string): string {
  return replaceSection(current, index, () => text)
}

// What one slide holds in the imported slides note, without its anchor line.
export function anchorText(slides: string, id: string): string {
  const out: string[] = []
  let inside = false
  for (const line of lines(slides)) {
    const anchor = ANCHOR.exec(line.trim())?.[1]
    if (anchor) inside = anchor === id
    else if (inside) out.push(line)
  }
  return out.join('').trim()
}

export function propertyOf(text: string, key: string): string | null {
  const { frontmatter } = splitFrontmatter(text)
  const match = new RegExp(`^${key}:[ \\t]*(.+?)[ \\t]*\\r?$`, 'm').exec(frontmatter)
  return match?.[1] ? match[1].replace(/^(["'])(.*)\1$/, '$2') : null
}
