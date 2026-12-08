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
  const markers = /^(?:(?:<!--(?:s\d+|src:\w+)-->)?[ \t]*\r?\n)*/.exec(text)?.[0] ?? ''
  const rest = text.slice(markers.length)
  const body = rest.trimEnd()
  return [markers, body, rest.slice(body.length)]
}

// By position: two sections may cite the same slide.
export function sectionBody(current: string, index: number): string {
  const section = splitDraft(current).sections[index]
  return section ? parts(section.text)[1].replace(/\r\n/g, '\n') : ''
}

export function editSection(current: string, index: number, body: string): string {
  const { head, sections } = splitDraft(current)
  const eol = current.includes('\r\n') ? '\r\n' : '\n'
  return joinDraft(
    head,
    sections.map((s, i) => {
      if (i !== index) return s
      const [markers, , tail] = parts(s.text)
      return { ...s, text: markers + body.trimEnd().replace(/\r?\n/g, eol) + tail }
    }),
  )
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
