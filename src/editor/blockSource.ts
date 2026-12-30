// Saves a note by keeping each block's original source and re-serialising only
// the blocks that changed. A block is a top-level block, or a single list item;
// an item's content is a small document of its own and is saved the same way.
import type { Editor } from '@tiptap/core'
import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import MarkdownIt from 'markdown-it'
import {
  childrenOf,
  closerOf,
  definitionsOf,
  isEmptyParagraph,
  linesOf,
  parseMarkdown,
  readChunks,
  serializeNodes,
  unitsOf,
  type Chunk,
  type Reader,
  type Unit,
} from './blockMap'

export interface BlockSaver {
  /** False if part of the source has no editor block: nothing can then be written. */
  readonly mapped: boolean
  /** The Markdown for `doc`, or null if it changed and the saver is not `mapped`. */
  save: (doc: PMNode) => string | null
  /** The loaded blocks that rewriting would change, which must stay as they are. */
  sourceOnly: () => Set<PMNode>
}

interface Context extends Reader {
  eol: string
  /** Link definitions from replaced source, which the serializer cannot write. */
  rescued: string[]
  /** The nodes the source was read as, each of which stands for its own lines only. */
  read: Set<PMNode>
}

/** The units now standing at one place, and the chunk they came from. */
interface Entry {
  chunk: number | null
  units: Unit[]
  mode: 'kept' | 'moved' | 'rewritten' | 'new'
}

/** A line copied from the source, by index, or a new one. */
type Line = number | string

const ITEM_PREFIX = /^([ \t]*(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|(?=[\r\n]|$)))(\[[ xX]\](?:[ \t]+|(?=[\r\n]|$)))?/
// markdown-it consumes a link definition without a token: its lines are the ones
// no token other than a container covers.
const CONTAINERS = new Set(['blockquote_open', 'bullet_list_open', 'ordered_list_open', 'list_item_open'])
const CONTAINER_PREFIX = /^(?:[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t])))*[ \t]*/
const DEFINITION = /^\[(?!\^)(?:\\.|[^\]\\])+\]:/
const PLAIN = new MarkdownIt({ html: true })

function range(start: number, end: number): number[] {
  return Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i)
}

const sameKind = (a: Unit, b: Unit | undefined) => a.list?.type === b?.list?.type

/**
 * Whether `now` is the block read as `was`, or a copy of it. Two blocks reading
 * the same may come from different source (an anchor the editor does not hold),
 * so a node that was read never stands in for another.
 */
function sameUnit(ctx: Context, was: Unit, now: Unit | undefined): boolean {
  if (!now || !sameKind(was, now)) return false
  return ctx.read.has(now.node) ? was.node === now.node : was.node.eq(now.node)
}

/** The editor's Markdown for these units, list items regrouped into their lists. */
function serialize(ctx: Context, units: Unit[]): string[] {
  const nodes: PMNode[] = []
  for (let i = 0; i < units.length; ) {
    const { node, list } = units[i] as Unit
    if (!list) {
      nodes.push(node)
      i++
      continue
    }
    const items: PMNode[] = []
    while (units[i]?.list === list) items.push((units[i++] as Unit).node)
    nodes.push(list.copy(Fragment.fromArray(items)))
  }
  // A table ends with a line break of its own.
  const markdown = serializeNodes(ctx.editor, nodes).replace(/\n+$/, '')
  return markdown ? markdown.split('\n').map((line) => line + ctx.eol) : []
}

function rescue(ctx: Context, lines: string[]): void {
  const covered = new Set(
    parseMarkdown(ctx.editor, lines.join(''))
      .tokens()
      .flatMap((t) => (t.map && !CONTAINERS.has(t.type) ? range(...t.map) : [])),
  )
  let inside = false
  lines.forEach((line, i) => {
    const bare = line.replace(CONTAINER_PREFIX, '').trimEnd()
    inside = !covered.has(i) && !!bare && (inside || DEFINITION.test(bare))
    if (inside) ctx.rescued.push(bare + ctx.eol)
  })
}

/** New Markdown for units that cannot keep the source of `chunk`. */
function replace(ctx: Context, lines: string[], chunk: Chunk | undefined, units: Unit[]): string[] {
  if (chunk) rescue(ctx, lines.slice(chunk.start, chunk.end))
  return serialize(ctx, units)
}

// ponytail: quadratic in the blocks between the first and the last edit; use a
// diff that scales with the number of changes if very large notes lag.
/** For each of `before`, its index in `after` along a longest common subsequence. */
function matchMiddle(ctx: Context, before: Unit[], after: Unit[]): (number | undefined)[] {
  const length = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0))
  const at = (i: number, j: number) => length[i]?.[j] ?? 0
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const row = length[i]
      if (row) {
        row[j] = sameUnit(ctx, before[i] as Unit, after[j]) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
      }
    }
  }
  const matches = new Array<number | undefined>(before.length)
  for (let i = 0, j = 0; i < before.length && j < after.length; ) {
    if (sameUnit(ctx, before[i] as Unit, after[j])) matches[i++] = j++
    else if (at(i + 1, j) >= at(i, j + 1)) i++
    else j++
  }
  return matches
}

/** `matchMiddle`, without building the table for the unchanged start and end. */
function matchUnits(ctx: Context, before: Unit[], after: Unit[]): (number | undefined)[] {
  const shortest = Math.min(before.length, after.length)
  const same = (i: number, j: number) => sameUnit(ctx, before[i] as Unit, after[j])
  let head = 0
  while (head < shortest && same(head, head)) head++
  // The editor keeps an empty paragraph after a list or table, which the source
  // does not have. Left in, it would end the unchanged end before it began.
  let end = after.length
  while (before.length && end > head && isEmptyParagraph((after[end - 1] as Unit).node) && !same(before.length - 1, end - 1)) end--
  let tail = 0
  while (tail < Math.min(before.length, end) - head && same(before.length - 1 - tail, end - 1 - tail)) tail++
  const middle = matchMiddle(ctx, before.slice(head, before.length - tail), after.slice(head, end - tail))
  return [
    ...range(0, head),
    ...Array.from(middle, (j) => (j === undefined ? undefined : j + head)),
    ...range(end - tail, end),
  ]
}

/** Whether two list items hold a block in common, as the halves of a split do. */
function shareContent(a: Unit, b: Unit): boolean {
  if (!a.list || !b.list) return false
  const own = childrenOf(a.node).filter((child) => !isEmptyParagraph(child))
  return childrenOf(b.node).some((child) => own.some((other) => other.eq(child)))
}

/**
 * Says where every current unit comes from: a chunk left in place, one moved
 * elsewhere, one rewritten where it stood, or nowhere.
 */
function align(ctx: Context, lines: string[], chunks: Chunk[], units: Unit[]): Entry[] {
  const entries = new Map<number, Entry>()
  const taken = new Set<number>()
  const used = new Set<number>()
  const claim = (chunk: number, at: number[], mode: Entry['mode']) => {
    entries.set(at[0] as number, { chunk, units: at.map((j) => units[j] as Unit), mode })
    at.forEach((j) => taken.add(j))
    used.add(chunk)
  }
  const sizeOf = (c: number) => chunks[c]?.units.length ?? 0

  const matches = matchUnits(
    ctx,
    chunks.flatMap((chunk) => chunk.units),
    units,
  )
  const anchors = [{ chunk: -1, from: 0, to: 0 }]
  let offset = 0
  chunks.forEach((chunk, c) => {
    const first = matches[offset]
    if (first !== undefined && chunk.units.every((_, i) => matches[offset + i] === first + i)) {
      claim(c, range(first, first + sizeOf(c)), 'kept')
      anchors.push({ chunk: c, from: first, to: first + sizeOf(c) })
    }
    offset += chunk.units.length
  })
  anchors.push({ chunk: chunks.length, from: units.length, to: units.length })

  chunks.forEach((chunk, c) => {
    if (used.has(c)) return
    const found = units.findIndex((_, j) =>
      chunk.units.every((unit, i) => !taken.has(j + i) && sameUnit(ctx, unit, units[j + i])),
    )
    if (found !== -1) claim(c, range(found, found + sizeOf(c)), 'moved')
  })

  anchors.slice(1).forEach((next, i) => {
    const previous = anchors[i] as (typeof anchors)[number]
    const old = range(previous.chunk + 1, next.chunk).filter((c) => !used.has(c))
    const now = range(previous.to, next.from).filter((j) => !taken.has(j) && !isEmptyParagraph(units[j]?.node))
    // A chunk holding several blocks is rewritten as a whole.
    const [only] = old
    if (old.length === 1 && only !== undefined && sizeOf(only) > 1 && now.length) {
      claim(only, now, 'rewritten')
      return
    }
    let o = 0
    now.forEach((j, k) => {
      const unit = units[j] as Unit
      for (; o < old.length; o++) {
        const c = old[o] as number
        const [was] = (chunks[c] as Chunk).units
        if (!was) continue
        const later = now.slice(k + 1).map((n) => units[n] as Unit)
        if (!shareContent(was, unit) && later.some((other) => shareContent(was, other))) return
        if (sizeOf(c) === 1 && !!was.list === !!unit.list) {
          claim(c, [j], 'rewritten')
          o++
          return
        }
        // Left for a later block of its own kind; without one it is gone.
        if (later.some((other) => !!other.list === !!was.list)) return
      }
    })
  })

  // A block that serialising would change, in a place or list it did not come
  // from (a copy, an item gone to another kind of list), takes its source along.
  const sourceOf = (unit: Unit) =>
    chunks.findIndex(
      (chunk) => chunk.units.length === 1 && chunk.units[0]?.node.eq(unit.node) && !survivesRewrite(ctx, lines, chunk),
    )

  return units.flatMap((unit, j): Entry[] => {
    const entry = entries.get(j)
    if (!entry && taken.has(j)) return []
    if (!entry || (entry.mode === 'rewritten' && entry.units.length === 1)) {
      const source = isEmptyParagraph(unit.node) ? -1 : sourceOf(unit)
      if (source !== -1) return [{ chunk: source, units: [unit], mode: 'moved' }]
    }
    if (entry) return [entry]
    return isEmptyParagraph(unit.node) ? [] : [{ chunk: null, units: [unit], mode: 'new' }]
  })
}

/** The line without its first `columns` of indentation; a tab reaches the next stop of four. */
function dedent(line: string, columns: number): string {
  const space = /^[ \t]*/.exec(line)?.[0] ?? ''
  if (!space.slice(0, columns).includes('\t')) return line.slice(Math.min(columns, space.length))
  let width = 0
  for (const char of space) width += char === '\t' ? 4 - (width % 4) : 1
  return ' '.repeat(Math.max(0, width - columns)) + line.slice(space.length)
}

/** The column where an item's content starts. */
const columnOf = (marker: string) => (/[ \t]$/.test(marker) ? marker.length : marker.length + 1)
const markerOf = (line: string | undefined) => ITEM_PREFIX.exec(line ?? '')?.[1] ?? null
/** The bullet of a marker, or the delimiter after its number. */
const symbolOf = (marker: string) => marker.trim().replace(/^\d+/, '')
const numberOf = (marker: string) => Number(/\d+/.exec(marker)?.[0])
const fitsList = (marker: string | null | undefined, list: PMNode): marker is string =>
  !!marker && /\d/.test(marker) === (list.type.name === 'orderedList')

/** An item's lines under another marker, its content moved to the new column. */
function withMarker(lines: string[], marker: string): string[] {
  const own = markerOf(lines[0])
  if (own === null || own === marker) return lines
  const [was, now] = [columnOf(own), columnOf(marker)]
  return lines.map((line, i) => {
    if (i === 0) {
      const rest = line.slice(own.length)
      return (rest.trim() ? marker.replace(/\S$/, '$& ') : marker) + rest
    }
    return was === now || !line.trim() ? line : ' '.repeat(now) + dedent(line, was)
  })
}

/** How far a numbered list counts from item to item; null if it follows no rule. */
type Step = 0 | 1 | null

function stepOf(sourceLists: string[][]): Step {
  const steps = sourceLists.flatMap((markers) =>
    markers.slice(1).map((marker, i) => numberOf(marker) - numberOf(markers[i] as string)),
  )
  if (steps.every((step) => step === 1)) return 1
  return steps.every((step) => step === 0) ? 0 : null
}

/**
 * The marker of an item that may not stand as it did. It follows the items
 * around it: their bullet or, in a numbered list, the number `step` makes due.
 * Where the source counted by no rule, an item keeps its own number.
 * `before` holds the markers of the items above it, `below` the one under it.
 * Null where neither it nor they have a marker of this kind of list.
 */
function markerFor(
  list: PMNode,
  own: string | null,
  before: string[],
  below: string | null,
  step: Step,
): string | null {
  const fits = (marker: string | null | undefined): marker is string => fitsList(marker, list)
  const previous = before.at(-1)
  const model = fits(previous) ? previous : fits(below) ? below : null
  const keep = fits(own) && (!model || symbolOf(own) === symbolOf(model)) ? own : null
  const style = keep ?? model
  if (list.type.name !== 'orderedList' || !style) return style

  // A number already due stays as written, leading zeros and all.
  const withNumber = (n: number) => (numberOf(style) === n ? style : style.replace(/\d+/, String(n)))
  if (!before.length) return withNumber((list.attrs['start'] as number | undefined) ?? 1)
  if (!fits(previous) || (keep && step === null)) return style
  return withNumber(numberOf(previous) + (step ?? 1))
}

function markRead(ctx: Context, chunks: Chunk[] | null): void {
  for (const chunk of chunks ?? []) for (const unit of chunk.units) ctx.read.add(unit.node)
}

/** A list item's marker, its checkbox, and its content read as a document of its own. */
function itemOf(ctx: Context, lines: string[], chunk: Chunk) {
  const [was] = chunk.units
  const [, marker, box = ''] = ITEM_PREFIX.exec(lines[chunk.start] ?? '') ?? []
  if (!was || marker === undefined) return null
  const oldBox = was.node.type.name === 'taskItem' ? box : ''
  const column = columnOf(marker)
  if (!chunk.content) {
    // A fence left open at the end of the item holds the blank lines after it.
    let end = chunk.end
    while (end < lines.length && !lines[end]?.trim()) end++
    const inner = lines
      .slice(chunk.start, end)
      .map((line, i) => (i === 0 ? line.slice(marker.length + oldBox.length) : dedent(line, column)))
    chunk.content = { lines: inner, chunks: readChunks(ctx, inner, childrenOf(was.node)) }
    markRead(ctx, chunk.content.chunks)
  }
  return { was, marker, oldBox, column, content: chunk.content }
}

/**
 * What Markdown renders to, differences of layout alone removed. Plain
 * markdown-it shares no code with the editor, so it sees what the editor loses.
 */
function rendered(markdown: string): string {
  const env = {}
  const tokens = PLAIN.parse(markdown, env)
  // A tight list and a loose one differ in layout alone.
  for (const token of tokens) if (token.type.startsWith('paragraph_')) token.hidden = false
  return (
    PLAIN.renderer
      .render(tokens, PLAIN.options, env)
      // Spaces inside code are content.
      .replace(/(<(pre|code)\b[\s\S]*?<\/\2>)|\s+/g, (_, code: string | undefined) => code ?? ' ')
      // Only around block tags: a space between two inline elements is content.
      .replace(/ ?(<\/?(?:p|ul|ol|li|table|thead|tbody|tr|th|td|blockquote|div|pre|h[1-6]|hr)\b[^>]*>) ?/g, '$1')
      .replace(/<li><p>\[X\]/g, '<li><p>[x]')
      .trim()
  )
}

/** Whether writing the chunk's units from the editor would render as its source does. */
function survivesRewrite(ctx: Context, lines: string[], { start, end, units }: Chunk): boolean {
  const read = (markdown: string) => {
    const html = rendered(ctx.definitions + markdown)
    // An item's number is the saver's to write, from its neighbours.
    return units.length === 1 && units[0]?.list ? html.replace(/<ol start="\d+">/, '<ol>') : html
  }
  return read(lines.slice(start, end).join('')) === read(serialize(ctx, units).join(''))
}

/** Adds the innermost blocks of `chunks` that rewriting would change. */
function findSourceOnly(ctx: Context, lines: string[], chunks: Chunk[], found: Set<PMNode>): void {
  for (const chunk of chunks) {
    if (survivesRewrite(ctx, lines, chunk)) continue
    const before = found.size
    const content = chunk.units.length === 1 && chunk.units[0]?.list ? itemOf(ctx, lines, chunk)?.content : null
    if (content?.chunks) findSourceOnly(ctx, content.lines, content.chunks, found)
    // Not traced to a block inside: the whole of it stays as written.
    if (found.size === before) chunk.units.forEach((unit) => found.add(unit.node))
  }
}

/**
 * A list item with its checkbox and the changed parts of its content rewritten,
 * or null if its content cannot be read.
 */
function rewriteItem(ctx: Context, lines: string[], chunk: Chunk, unit: Unit): Line[] | null {
  const item = itemOf(ctx, lines, chunk)
  if (!item?.content.chunks) return null
  const { was, marker, oldBox, column } = item
  const { lines: inner, chunks } = item.content
  const length = chunk.end - chunk.start

  // The blank lines after the item are the outer document's to write.
  const out = splice(ctx, inner, chunks, unitsOf(childrenOf(unit.node)), unit.list?.attrs['tight'] === true).filter(
    (line) => typeof line !== 'number' || line < length,
  )
  let checkbox = ''
  if (unit.node.type.name === 'taskItem') {
    const unchanged = oldBox && was.node.attrs['checked'] === unit.node.attrs['checked']
    checkbox = unchanged ? oldBox.replace(/\]$/, '] ') : `[${unit.node.attrs['checked'] ? 'x' : ' '}] `
  }
  const head = marker.replace(/\S$/, '$& ') + checkbox
  if (!out.length) return [head + ctx.eol]
  return out.map((line, i) => {
    const text = typeof line === 'number' ? (inner[line] ?? '') : line
    // Unchanged lines stay copies, so that an item further out keeps them too.
    if (i === 0) return line === 0 && head === marker + oldBox ? chunk.start : head + text
    if (typeof line === 'number' && line > 0) return chunk.start + line
    return text.trim() ? ' '.repeat(column) + text : text
  })
}

/** The lines of one entry. `before`, `below` and `step` describe the list it is in. */
function render(
  ctx: Context,
  lines: string[],
  chunks: Chunk[],
  { chunk: c, units, mode }: Entry,
  before: string[],
  below: () => string | null,
  step: () => Step,
): Line[] {
  const chunk = c === null ? undefined : chunks[c]
  const [unit] = units
  const list = units.length === 1 ? unit?.list : null
  if (!list || !unit) {
    if (chunk && (mode === 'kept' || mode === 'moved')) return range(chunk.start, chunk.end)
    return replace(ctx, lines, chunk, units)
  }

  const was = chunk?.units.length === 1 ? chunk.units[0] : undefined
  const item = chunk && was?.list ? chunk : undefined
  let text: Line[] | null = null
  if (item) text = mode === 'rewritten' ? rewriteItem(ctx, lines, item, unit) : range(item.start, item.end)
  text ??= replace(ctx, lines, chunk, units)
  const marker = item ? markerOf(lines[item.start]) : null
  // Still first, or a bullet left in place: the marker stands.
  const stillFirst = !before.length && was?.list?.firstChild === was?.node
  const settled = mode === 'kept' && list.type.name !== 'orderedList'
  const wanted =
    fitsList(marker, list) && (stillFirst || settled)
      ? marker
      : (markerFor(list, marker, before, below(), step()) ?? markerOf(serialize(ctx, units)[0]))
  const textOf = (line: Line | undefined) => (typeof line === 'number' ? lines[line] : line) ?? ''
  if (!wanted || markerOf(textOf(text[0])) === wanted) return text
  return withMarker(text.map(textOf), wanted)
}

const inPlace = (entry: Entry) => entry.mode === 'kept' || entry.mode === 'rewritten'

/** Whether the two stand as they did in the source, so its gap still separates them. */
function stillNeighbours(chunks: Chunk[], a: Entry, b: Entry): boolean {
  const sameShape = ({ chunk, units }: Entry) => {
    const old = chunks[chunk as number]?.units
    return (
      old?.length === units.length &&
      old.every((unit, i) => unit.node.type === units[i]?.node.type && unit.list?.type === units[i]?.list?.type)
    )
  }
  return inPlace(a) && inPlace(b) && b.chunk === (a.chunk as number) + 1 && sameShape(a) && sameShape(b)
}

/** A block as it will be written, for judging how it meets its neighbour. */
interface Placed {
  unit: Unit
  firstLine: string
  marker: string | null
}

/**
 * Whether Markdown would read `b` as part of `a` with only blank lines between
 * them. `oneList` says the source wrote their two editor lists as one.
 */
function wouldJoin(a: Placed, b: Placed, oneList: boolean): boolean {
  const indented = (block: Placed) => /^[ \t]/.test(block.firstLine)
  const { list } = a.unit
  if (!list) return a.unit.node.type.name === 'codeBlock' && indented(a) && indented(b)
  if (list === b.unit.list) return false
  if (indented(b)) return true
  return !oneList && !!a.marker && !!b.marker && symbolOf(a.marker) === symbolOf(b.marker)
}

/**
 * What goes between two blocks that were not neighbours in the source, so that
 * neither is read as part of the other.
 */
function separate(
  ctx: Context,
  between: Line[],
  blank: (line: Line) => boolean,
  a: Unit,
  b: Unit,
  joins: boolean,
  tight: boolean,
): Line[] {
  if (!between.every(blank)) {
    // Link definitions and other unshown source: keep them, set apart.
    const first = between[0] as Line
    const last = between.at(-1) as Line
    return [...(blank(first) ? [] : [ctx.eol]), ...between, ...(blank(last) ? [] : [ctx.eol])]
  }
  // Only a block of its own keeps these apart, and an empty comment shows nothing.
  if (joins) return [ctx.eol, `<!-- -->${ctx.eol}`, ctx.eol]
  if (a.list && b.list) {
    if (b.list.attrs['tight'] === true) return []
    return between.length ? between : [ctx.eol]
  }
  // In a tight item, a list may follow its paragraph directly.
  const interrupts = !!b.list && !!b.node.textContent && (b.list.attrs['start'] ?? 1) === 1
  if (tight && a.node.type.name === 'paragraph' && interrupts) return []
  return between.length ? between : [ctx.eol]
}

/**
 * The new lines of a document whose source `lines` were read as `chunks`.
 * `followed` says whether more text will be put after them.
 */
function splice(
  ctx: Context,
  lines: string[],
  chunks: Chunk[],
  units: Unit[],
  tight: boolean,
  followed: () => boolean = () => false,
): Line[] {
  const entries = align(ctx, lines, chunks, units)
  const present = new Set(entries.map((entry) => entry.chunk))
  chunks.forEach((chunk, c) => {
    if (!present.has(c)) rescue(ctx, lines.slice(chunk.start, chunk.end))
  })
  // Serialising the same as before is no change: a link showing its source, say.
  for (const entry of entries) {
    const old = chunks[entry.chunk ?? -1]?.units
    if (entry.mode !== 'rewritten' || !old) continue
    const sameLists = old.every((unit, i) => sameKind(unit, entry.units[i]))
    if (sameLists && serialize(ctx, old).join('') === serialize(ctx, entry.units).join('')) entry.mode = 'kept'
  }

  const textOf = (line: Line | undefined) => (typeof line === 'number' ? lines[line] : line) ?? ''
  const blank = (line: Line) => !textOf(line).trim()
  const gap = (k: number) => range(chunks[k - 1]?.end ?? 0, chunks[k]?.start ?? lines.length)
  const gaps = (from: number, to: number) => range(from, to + 1).flatMap(gap)
  const chunksIn = (list: PMNode) =>
    entries.flatMap((e) => (e.chunk !== null && e.units[0]?.list === list ? [e.chunk] : []))
  // A list mixing tasks and bullets is one list in the source, two in the editor.
  const oneList = (a: PMNode | null, b: PMNode | null) =>
    !!a && !!b && a.type !== b.type && Math.min(...chunksIn(b)) === Math.max(...chunksIn(a)) + 1
  // The source's last block may run to the end: whatever follows needs it closed.
  const lastChunk = chunks.at(-1)
  const closer = lastChunk ? closerOf(lines.slice(lastChunk.start, lastChunk.end)) : null
  let open: { at: number; entry: number } | undefined
  const markers = new Map<PMNode, string[]>()
  const markerBelow = (list: PMNode, at: number) => {
    const below = entries.find((e, i) => i > at && e.chunk !== null && e.units[0]?.list === list)
    return markerOf(lines[chunks[below?.chunk ?? -1]?.start ?? -1])
  }

  // The numbers the source gave the lists this list's items come from.
  const sourceNumbers = (list: PMNode) =>
    [...new Set(chunksIn(list).map((c) => chunks[c]?.units[0]?.list))].map((source) =>
      chunks.flatMap((chunk) => {
        const marker = chunk.units[0]?.list === source ? markerOf(lines[chunk.start]) : null
        return marker && /\d/.test(marker) ? [marker] : []
      }),
    )

  const leading = gap(0)
  const out: Line[] = chunks.length || !leading.every(blank) ? [...leading] : []
  let unwritten = 1
  let previous: { entry: Entry; placed: Placed } | undefined
  entries.forEach((entry, i) => {
    const list = entry.units[0]?.list
    const before = (list && markers.get(list)) || []
    const text = render(
      ctx,
      lines,
      chunks,
      entry,
      before,
      () => (list ? markerBelow(list, i) : null),
      () => (list ? stepOf(sourceNumbers(list)) : null),
    )
    const firstLine = textOf(text[0])
    const marker = markerOf(firstLine)

    let between: Line[] = []
    if (inPlace(entry)) {
      const c = entry.chunk as number
      if (c > 0) between = gaps(unwritten, c)
      // A block moved from the top leaves no blank line behind there.
      if (!previous && entries.some((e) => e.mode === 'moved')) between = between.filter((line) => !blank(line))
      unwritten = c + 1
    }
    if (previous && !stillNeighbours(chunks, previous.entry, entry)) {
      const a = previous.placed
      const b = { unit: entry.units[0] as Unit, firstLine, marker }
      const joins = wouldJoin(a, b, oneList(a.unit.list, b.unit.list))
      between = separate(ctx, between, blank, a.unit, b.unit, joins, tight)
    }
    if (list && marker) {
      before.push(marker)
      markers.set(list, before)
    }
    out.push(...between, ...text)
    if (closer && entry.chunk === chunks.length - 1 && typeof text[0] === 'number') open = { at: out.length, entry: i }
    previous = { entry, placed: { unit: entry.units.at(-1) as Unit, firstLine, marker } }
  })

  if (chunks.length) {
    // Blank lines of removed blocks do not pile up at the end.
    const rest = gaps(unwritten, chunks.length)
    const tail = rest.every(blank) ? gap(chunks.length) : rest
    const settled = previous && inPlace(previous.entry) && previous.entry.chunk === chunks.length - 1
    const [first] = tail
    if (previous && !settled && first !== undefined && !blank(first)) out.push(ctx.eol)
    out.push(...tail)
  }
  if (closer && open && (open.entry < entries.length - 1 || followed())) out.splice(open.at, 0, closer + ctx.eol)
  return out
}

/**
 * A saver for a note whose body is `source`, giving the Markdown for any later
 * state of the document that was loaded from it.
 */
export function blockSaver(editor: Editor, source: string): BlockSaver {
  const ctx: Context = {
    editor,
    definitions: definitionsOf(editor, source),
    eol: source.includes('\r\n') ? '\r\n' : '\n',
    rescued: [],
    read: new Set(),
  }
  const lines = linesOf(source)
  const parsed = parseMarkdown(editor, source).nodes
  // The editor's own blocks where it still holds the source: sourceOnly() names them.
  const current = childrenOf(editor.state.doc)
  const loaded = parsed.every((node, i) => current[i]?.eq(node)) ? current.slice(0, parsed.length) : parsed
  const chunks = readChunks(ctx, lines, loaded)
  markRead(ctx, chunks)
  // The editor appends an empty paragraph after a trailing non-paragraph.
  const markdown = (nodes: PMNode[]) =>
    serializeNodes(editor, isEmptyParagraph(nodes.at(-1)) ? nodes.slice(0, -1) : nodes)

  return {
    mapped: chunks !== null,
    sourceOnly() {
      const found = new Set<PMNode>()
      if (chunks) findSourceOnly(ctx, lines, chunks, found)
      return found
    },
    save(doc) {
      const after = childrenOf(doc)
      // The editor may have dropped text it could not place: never write that back.
      if (!chunks) return markdown(after) === markdown(loaded) ? source : null
      ctx.rescued = []
      const spliced = splice(ctx, lines, chunks, unitsOf(after), false, () => ctx.rescued.length > 0)
      const out = spliced.map((line) => (typeof line === 'number' ? (lines[line] ?? '') : line))
      if (ctx.rescued.length) out.push(ctx.eol, ...ctx.rescued)
      const text = out
        .map((line, i) => (i < out.length - 1 && !/[\r\n]$/.test(line) ? line + ctx.eol : line))
        .join('')
      if (!/[\r\n]$/.test(source)) return text.replace(/[\r\n]+$/, '')
      return /[\r\n]$/.test(text) ? text : text + ctx.eol
    },
  }
}
