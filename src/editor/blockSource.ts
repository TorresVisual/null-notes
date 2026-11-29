// Spike (TorresVisual/null-ide#159): save a note by keeping each block's
// original source and re-serialising only the blocks that changed. Not wired
// into the app.
import { createDocument, Editor } from '@tiptap/core'
import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import { splitFrontmatter } from '../lib/frontmatter'
import { coreExtensions } from './extensions'

interface Token {
  type: string
  level: number
  nesting: number
  map: [number, number] | null
}

interface Parser {
  parse: (markdown: string) => string
  md: { parse: (markdown: string, env: object) => Token[] }
}

interface MarkdownStorage {
  options: object
  parser: { constructor: new (editor: Editor, options: object) => Parser }
  serializer: { serialize: (content: Fragment) => string }
}

/** Lines `[start, end)` of the body, and the editor blocks they produced. */
export interface SourceBlock {
  start: number
  end: number
  nodes: PMNode[]
}

export interface OpenNote {
  editor: Editor
  frontmatter: string
  /** Body lines, each with its own terminator. */
  lines: string[]
  blocks: SourceBlock[]
  /** First body line that could not be matched to an editor block, if any. */
  unmappedAt: number | null
  /** The editor blocks a slice of this note produces on its own. */
  parseSlice: (markdown: string) => PMNode[]
  /** The serialiser's Markdown for these blocks. */
  serialize: (nodes: PMNode[]) => string
  save: () => string
}

interface Source {
  lines: string[]
  tokens: Token[]
  eol: string
  serialize: (nodes: PMNode[]) => string
}

type Range = [start: number, end: number]

// `(?!:)`: PowerShell's `[Environment]::…` is not a definition.
const LINK_DEFINITION = /^ {0,3}\[(?!\^)[^\]]+\]:(?!:)/
const ITEM_PREFIX = /^([ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]*)(\[[ xX]\][ \t]*)?/
const LIST_NODES = new Set(['bulletList', 'orderedList', 'taskList'])
const LIST_TOKENS = new Set(['bullet_list_open', 'ordered_list_open'])

function markdownStorage(editor: Editor): MarkdownStorage {
  return (editor.storage as unknown as { markdown: MarkdownStorage }).markdown
}

export function childrenOf(node: PMNode): PMNode[] {
  return Array.from({ length: node.childCount }, (_, i) => node.child(i))
}

function isList(node: PMNode | undefined): boolean {
  return !!node && LIST_NODES.has(node.type.name)
}

function isEmptyParagraph(node: PMNode | undefined): boolean {
  return node?.type.name === 'paragraph' && node.childCount === 0
}

export function parseMarkdown(editor: Editor, markdown: string): { nodes: PMNode[]; tokens: () => Token[] } {
  const storage = markdownStorage(editor)
  // A parser of its own: tiptap-markdown re-registers every custom rule on each
  // parse, so reusing one parser stacks them without limit.
  const parser = new storage.parser.constructor(editor, storage.options)
  const nodes = childrenOf(createDocument(parser.parse(markdown), editor.schema, editor.options.parseOptions))
  return {
    nodes: nodes.length === 1 && isEmptyParagraph(nodes[0]) ? [] : nodes,
    tokens: () => parser.md.parse(markdown, {}),
  }
}

function trimBlank(lines: string[], [start, end]: Range): Range {
  while (end > start && !lines[end - 1]?.trim()) end--
  return [start, end]
}

function text(lines: string[], start: number, end: number): string {
  return lines.slice(start, end).join('')
}

function terminator(line: string | undefined): string {
  return /\r?\n$|\r$/.exec(line ?? '')?.[0] ?? ''
}

const SENTINEL = 'blocksourcesentinel'
// ponytail: an HTML wrapper spanning more source blocks than this stays unmapped,
// which bounds a search that is otherwise quadratic.
const MAX_RUN = 100

/** Reference link definitions, which a slice needs wherever they were written. */
export function definitionsOf(lines: string[]): string {
  const definitions = lines.filter((line) => LINK_DEFINITION.test(line)).join('')
  return definitions ? `${definitions}\n\n` : ''
}

/**
 * The editor blocks a slice of a note produces. Parsed with a paragraph after
 * it, so that "no blocks" and "one empty paragraph" (a bare anchor) differ.
 */
function parseSlice(editor: Editor, markdown: string): PMNode[] {
  const nodes = parseMarkdown(editor, `${markdown}\n\n${SENTINEL}`).nodes
  // An unclosed fence or HTML wrapper swallows the sentinel.
  return nodes.at(-1)?.textContent === SENTINEL ? nodes.slice(0, -1) : parseMarkdown(editor, markdown).nodes
}

/**
 * Pairs each run of source lines with the editor blocks it parses to on its own.
 * Runs grow until they do, which covers HTML wrappers spanning several tokens.
 */
function mapBlocks(editor: Editor, lines: string[], tokens: Token[], nodes: PMNode[]): SourceBlock[] | number {
  const ranges = tokens
    .flatMap((token) => (token.level === 0 && token.nesting !== -1 && token.map ? [trimBlank(lines, token.map)] : []))
    .filter(([start, end]) => end > start)
  const prelude = definitionsOf(lines)
  const blocks: SourceBlock[] = []
  let node = 0
  for (let first = 0; first < ranges.length; ) {
    const limit = Math.min(ranges.length, first + MAX_RUN)
    let last = first
    for (; last < limit; last++) {
      const start = ranges[first]?.[0] ?? 0
      const end = ranges[last]?.[1] ?? 0
      const own = parseSlice(editor, prelude + text(lines, start, end))
      if (own.every((child, i) => nodes[node + i]?.eq(child))) {
        // A run with no editor blocks (a bare anchor, say) stays part of the gap.
        if (own.length) blocks.push({ start, end, nodes: nodes.slice(node, node + own.length) })
        node += own.length
        break
      }
    }
    if (last === limit) return ranges[first]?.[0] ?? 0
    first = last + 1
  }
  return node === nodes.length ? blocks : lines.length
}

/** For each node of `before`, its index in `after` along a longest common subsequence. */
function matchNodes(before: PMNode[], after: PMNode[]): (number | undefined)[] {
  const length = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0))
  const at = (i: number, j: number) => length[i]?.[j] ?? 0
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const row = length[i]
      if (row) row[j] = before[i]?.eq(after[j] as PMNode) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
    }
  }
  const matches = new Array<number | undefined>(before.length)
  for (let i = 0, j = 0; i < before.length && j < after.length; ) {
    if (before[i]?.eq(after[j] as PMNode)) matches[i++] = j++
    else if (at(i + 1, j) >= at(i, j + 1)) i++
    else j++
  }
  return matches
}

/** `matchNodes`, without building the table for the unchanged start and end. */
function matchBlocks(before: PMNode[], after: PMNode[]): (number | undefined)[] {
  const shortest = Math.min(before.length, after.length)
  const same = (i: number, j: number) => before[i]?.eq(after[j] as PMNode)
  let head = 0
  while (head < shortest && same(head, head)) head++
  let tail = 0
  while (tail < shortest - head && same(before.length - 1 - tail, after.length - 1 - tail)) tail++
  const middle = matchNodes(before.slice(head, before.length - tail), after.slice(head, after.length - tail))
  return [
    ...Array.from({ length: head }, (_, i) => i),
    ...Array.from(middle, (j) => (j === undefined ? undefined : j + head)),
    ...Array.from({ length: tail }, (_, i) => after.length - tail + i),
  ]
}

function childTokens(source: Source, [start, end]: Range, wanted: (token: Token) => boolean): Token[] {
  // By starting line: a token's map may run past its text into blank lines.
  const inside = source.tokens.filter((t) => wanted(t) && t.map && t.map[0] >= start && t.map[0] < end)
  const level = Math.min(...inside.map((t) => t.level))
  return inside.filter((t) => t.level === level)
}

function rangesOf(source: Source, tokens: Token[]): Range[] {
  return tokens.flatMap((t) => (t.map ? [trimBlank(source.lines, t.map)] : []))
}

function sameNodes(a: PMNode[], b: PMNode[]): boolean {
  return a.length === b.length && a.every((node, i) => node.eq(b[i] as PMNode))
}

/** One list item: the marker stays as written, nested lists are handled on their own. */
function spliceItem(source: Source, range: Range, before: PMNode, after: PMNode): string | null {
  const [start, end] = range
  const prefix = ITEM_PREFIX.exec(source.lines[start] ?? '')
  // A marker alone on its line has its text below: it needs a space once joined.
  const marker = prefix?.[1]?.replace(/\S$/, '$& ')
  if (!marker || before.type !== after.type) return null

  // `head` precedes the first nested list and may be rewritten. In `rest`, only
  // the lists may change: anything else there is kept as written.
  const split = (item: PMNode) => {
    const children = childrenOf(item)
    const found = children.findIndex(isList)
    const first = found === -1 ? children.length : found
    const rest = children.slice(first)
    return { head: children.slice(0, first), rest, lists: rest.filter(isList) }
  }
  const old = split(before)
  const next = split(after)
  const restHolds =
    old.rest.length === next.rest.length &&
    old.rest.every((node, i) => (isList(node) ? isList(next.rest[i]) : node.eq(next.rest[i] as PMNode)))
  // Without a nested list of its own, any list in the source belongs to `head`
  // (inside a quote, say) and is serialised with it.
  const sublists = old.lists.length
    ? rangesOf(source, childTokens(source, [start + 1, end], (t) => LIST_TOKENS.has(t.type)))
    : []
  // One Markdown list is several editor lists when it mixes tasks and bullets.
  const group = (lists: PMNode[]) => (sublists.length === 1 ? [lists] : lists.map((list) => [list]))
  if (group(old.lists).length !== sublists.length || !restHolds) return null

  const headEnd = trimBlank(source.lines, [start, sublists[0]?.[0] ?? end])[1]
  let out: string
  if (sameNodes(old.head, next.head) && before.sameMarkup(after)) {
    out = text(source.lines, start, headEnd)
  } else {
    const checkbox = after.type.name === 'taskItem' ? `[${after.attrs.checked ? 'x' : ' '}] ` : ''
    const indent = ' '.repeat(marker.length)
    out =
      source
        .serialize(next.head)
        .split('\n')
        .map((line, i) => (i === 0 ? marker + checkbox + line : line && indent + line))
        .join(source.eol) + terminator(source.lines[headEnd - 1])
  }

  let line = headEnd
  for (const [i, sublist] of sublists.entries()) {
    const was = group(old.lists)[i] as PMNode[]
    const now = group(next.lists)[i] as PMNode[]
    const spliced = sameNodes(was, now) ? text(source.lines, ...sublist) : spliceList(source, sublist, was, now)
    if (spliced === null) return null
    out += text(source.lines, line, sublist[0]) + spliced
    line = sublist[1]
  }
  return out + text(source.lines, line, end)
}

// ponytail: adding or removing an item rewrites the whole list; #170 can align
// items the way top-level blocks are aligned.
function spliceList(source: Source, range: Range, before: PMNode[], after: PMNode[]): string | null {
  const items = rangesOf(source, childTokens(source, range, (t) => t.type === 'list_item_open'))
  const sameShape =
    before.length === after.length &&
    before.every((list, i) => list.sameMarkup(after[i] as PMNode) && list.childCount === after[i]?.childCount)
  const old = before.flatMap(childrenOf)
  const next = after.flatMap(childrenOf)
  if (!sameShape || items.length !== old.length) return null
  let out = ''
  let line = range[0]
  for (const [i, item] of items.entries()) {
    const was = old[i] as PMNode
    const now = next[i] as PMNode
    const spliced = was.eq(now) ? text(source.lines, ...item) : spliceItem(source, item, was, now)
    if (spliced === null) return null
    out += text(source.lines, line, item[0]) + spliced
    line = item[1]
  }
  return out + text(source.lines, line, range[1])
}

function rewrite(source: Source, block: SourceBlock, nodes: PMNode[]): string {
  if (block.nodes.every(isList) && nodes.every(isList)) {
    const spliced = spliceList(source, [block.start, block.end], block.nodes, nodes)
    if (spliced !== null) return spliced
  }
  return source.serialize(nodes).replace(/\n/g, source.eol) + terminator(source.lines[block.end - 1])
}

function splice(source: Source, blocks: SourceBlock[], after: PMNode[]): string {
  const { lines, eol } = source
  const matches = matchBlocks(
    blocks.flatMap((block) => block.nodes),
    after,
  )
  let out = ''
  let line = 0
  let node = 0
  let offset = 0
  let changed: SourceBlock[] = []

  const flush = (until: number) => {
    const nodes = after.slice(node, until)
    // Same count on both sides: pair them up, so the gaps between survive.
    const paired = changed.length === nodes.length && changed.every((block) => block.nodes.length === 1)
    for (const [i, block] of changed.entries()) {
      const own = paired ? [nodes[i] as PMNode] : i === 0 ? nodes : []
      out += text(lines, line, block.start) + (own.length ? rewrite(source, block, own) : '')
      line = block.end
    }
    if (!changed.length && nodes.length) {
      if (out && !/\n\r?\n$/.test(out)) out += out.endsWith('\n') ? eol : eol + eol
      out += source.serialize(nodes).replace(/\n/g, eol) + eol + eol
    }
    changed = []
  }

  for (const block of blocks) {
    const first = matches[offset]
    const kept = first !== undefined && block.nodes.every((_, i) => matches[offset + i] === first + i)
    offset += block.nodes.length
    if (!kept) {
      changed.push(block)
      continue
    }
    flush(first)
    out += text(lines, line, block.end)
    line = block.end
    node = first + block.nodes.length
  }
  flush(after.length)
  return out + text(lines, line, lines.length)
}

export function openNote(content: string): OpenNote {
  const { frontmatter, body } = splitFrontmatter(content)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new Editor({ element, extensions: coreExtensions, content: body })
  editor.on('destroy', () => element.remove())

  const lines = body.split(/(?<=\n)|(?<=\r)(?!\n)/).filter(Boolean)
  const all = childrenOf(editor.state.doc)
  const loaded = all.length === 1 && isEmptyParagraph(all[0]) ? [] : all
  const tokens = parseMarkdown(editor, body).tokens()
  const found = mapBlocks(editor, lines, tokens, loaded)
  // An unmapped note keeps one block, for measuring; `save` refuses to write it.
  const blocks = typeof found === 'number' ? [{ start: 0, end: lines.length, nodes: loaded }] : found
  const source: Source = {
    lines,
    tokens,
    eol: body.includes('\r\n') ? '\r\n' : '\n',
    serialize: (nodes) => markdownStorage(editor).serializer.serialize(Fragment.fromArray(nodes)),
  }

  return {
    editor,
    frontmatter,
    lines,
    blocks,
    unmappedAt: typeof found === 'number' ? found : null,
    parseSlice: (markdown) => parseSlice(editor, definitionsOf(lines) + markdown),
    serialize: source.serialize,
    save() {
      const after = childrenOf(editor.state.doc)
      // The editor appends an empty paragraph after a trailing non-paragraph.
      if (isEmptyParagraph(after.at(-1)) && !isEmptyParagraph(loaded.at(-1))) after.pop()
      if (sameNodes(loaded, after)) return content
      // The editor may have dropped text it could not place: never write that back.
      if (typeof found === 'number') throw new Error(`Source only: no editor block for line ${found + 1}`)
      return frontmatter + splice(source, blocks, after)
    },
  }
}
