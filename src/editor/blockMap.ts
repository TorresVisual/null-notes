// Finds which lines of a Markdown source each editor block was read from, for
// blockSource.ts. A list is mapped item by item.
import { createDocument, type Editor } from '@tiptap/core'
import { Fragment, type Node as PMNode } from '@tiptap/pm/model'

export interface Token {
  type: string
  level: number
  nesting: number
  map: [number, number] | null
}

interface Env {
  references?: Record<string, { href: string; title: string }>
}

interface Parser {
  parse: (markdown: string) => string
  md: { parse: (markdown: string, env: Env) => Token[] }
}

interface MarkdownStorage {
  options: object
  parser: { constructor: new (editor: Editor, options: object) => Parser }
  serializer: { serialize: (content: Fragment) => string }
}

/** Lines `[start, end)` and the editor blocks they produced. */
export interface SourceBlock {
  start: number
  end: number
  nodes: PMNode[]
}

/** What the issue calls a block: a top-level block, or a single list item. */
export interface Unit {
  node: PMNode
  /** The list holding the node, for a list item. */
  list: PMNode | null
}

/** The units read from lines `[start, end)`. */
export interface Chunk {
  start: number
  end: number
  units: Unit[]
  /** A list item's content, once it has been read. */
  content?: { lines: string[]; chunks: Chunk[] | null }
}

export interface Reader {
  editor: Editor
  /** The note's link definitions, which a slice needs wherever they were written. */
  definitions: string
}

type Range = [start: number, end: number]

const LIST_NODES = new Set(['bulletList', 'orderedList', 'taskList'])
const SENTINEL = 'blocksourcesentinel'
// ponytail: an HTML wrapper spanning more source blocks than this stays unmapped,
// which bounds a search that is otherwise quadratic.
const MAX_RUN = 100

function markdownStorage(editor: Editor): MarkdownStorage {
  return (editor.storage as unknown as { markdown: MarkdownStorage }).markdown
}

export function childrenOf(node: PMNode): PMNode[] {
  return Array.from({ length: node.childCount }, (_, i) => node.child(i))
}

export function isEmptyParagraph(node: PMNode | undefined): boolean {
  return node?.type.name === 'paragraph' && node.childCount === 0
}

export function unitsOf(nodes: PMNode[]): Unit[] {
  return nodes.flatMap<Unit>((node) =>
    LIST_NODES.has(node.type.name)
      ? childrenOf(node).map((item) => ({ node: item, list: node }))
      : [{ node, list: null }],
  )
}

/** Each line with its own terminator. */
export function linesOf(markdown: string): string[] {
  return markdown.split(/(?<=\n)|(?<=\r)(?!\n)/).filter(Boolean)
}

const snapshots = new WeakMap<Editor, Editor>()

/**
 * The editor as tiptap-markdown needs it, with each extension's fields read once.
 * TipTap builds `storage` and `options` anew on every read, and the library reads
 * them for every extension on every parse and serialise.
 */
function snapshotOf(editor: Editor): Editor {
  let snapshot = snapshots.get(editor)
  if (!snapshot) {
    const extensions = editor.extensionManager.extensions.map(({ name, type, options, storage }) => ({ name, type, options, storage }))
    snapshot = Object.create(editor, { extensionManager: { value: { extensions } } }) as Editor
    snapshots.set(editor, snapshot)
  }
  return snapshot
}

export function serializeNodes(editor: Editor, nodes: PMNode[]): string {
  const Serializer = markdownStorage(editor).serializer.constructor as new (editor: Editor) => MarkdownStorage['serializer']
  return new Serializer(snapshotOf(editor)).serialize(Fragment.fromArray(nodes))
}

export function parseMarkdown(editor: Editor, markdown: string) {
  const storage = markdownStorage(editor)
  // A parser of its own: tiptap-markdown re-registers every custom rule on each
  // parse, so reusing one parser stacks them without limit.
  const parser = new storage.parser.constructor(snapshotOf(editor), storage.options)
  const nodes = childrenOf(createDocument(parser.parse(markdown), editor.schema, editor.options.parseOptions))
  return {
    nodes: nodes.length === 1 && isEmptyParagraph(nodes[0]) ? [] : nodes,
    tokens: (env: Env = {}) => parser.md.parse(markdown, env),
  }
}

export function definitionsOf(editor: Editor, markdown: string): string {
  const env: Env = {}
  parseMarkdown(editor, markdown).tokens(env)
  const definitions = Object.entries(env.references ?? {})
    .filter(([label]) => !label.startsWith('^'))
    .map(([label, { href, title }]) => `[${label}]: <${href}>${title ? ` "${title.replace(/["\\]/g, '\\$&')}"` : ''}\n`)
    .join('')
  return definitions && `${definitions}\n`
}

/**
 * The editor blocks a slice of a note produces. Parsed with a paragraph after
 * it, so that "no blocks" and "one empty paragraph" (a bare anchor) differ.
 * `closed` is false where an unclosed fence or HTML wrapper swallows that.
 */
function readSlice({ editor, definitions }: Reader, markdown: string): { nodes: PMNode[]; closed: boolean } {
  const nodes = parseMarkdown(editor, `${definitions}${markdown}\n\n${SENTINEL}`).nodes
  const last = nodes.at(-1)
  // A wrapper holding nothing but the sentinel has its text too.
  return last?.type.name === 'paragraph' && last.textContent === SENTINEL
    ? { nodes: nodes.slice(0, -1), closed: true }
    : { nodes: parseMarkdown(editor, definitions + markdown).nodes, closed: false }
}

export function parseSlice(reader: Reader, markdown: string): PMNode[] {
  return readSlice(reader, markdown).nodes
}

function trimBlank(lines: string[], [start, end]: Range): Range {
  while (end > start && !lines[end - 1]?.trim()) end--
  return [start, end]
}

/** What closes the code fence or comment these lines leave open, if they do. */
export function closerOf(lines: string[]): string | null {
  const fence = /^ {0,3}(`{3,}|~{3,})/.exec(lines[0] ?? '')?.[1]
  if (fence) {
    const closing = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`)
    return lines.slice(1).some((line) => closing.test(line)) ? null : fence
  }
  const text = lines.join('')
  return /^ {0,3}<!--/.test(text) && !text.includes('-->') ? '-->' : null
}

/**
 * Pairs each run of source lines with the editor blocks it parses to on its own.
 * Runs grow until they do and are closed, which covers HTML wrappers spanning
 * several tokens. Returns the first line that has no editor block if there is one.
 */
export function mapBlocks(reader: Reader, lines: string[], tokens: Token[], nodes: PMNode[]): SourceBlock[] | number {
  const ranges = tokens
    .flatMap((token) => (token.level === 0 && token.nesting !== -1 && token.map ? [trimBlank(lines, token.map)] : []))
    .filter(([start, end]) => end > start)
  const blocks: SourceBlock[] = []
  let node = 0
  for (let first = 0; first < ranges.length; ) {
    const limit = Math.min(ranges.length, first + MAX_RUN)
    let last = first
    for (; last < limit; last++) {
      const start = ranges[first]?.[0] ?? 0
      let end = ranges[last]?.[1] ?? 0
      // Only the note's last fence or comment may stay open: any other open run
      // may have lost the text behind it. It holds the blank lines after it too.
      const open = first === last && last === ranges.length - 1 && closerOf(lines.slice(start, end)) !== null
      if (open) end = lines.length
      const { nodes: own, closed } = readSlice(reader, lines.slice(start, end).join(''))
      // An open wrapper reads like the closed one, but its closing tag is still to come.
      if ((closed || open) && own.every((child, i) => nodes[node + i]?.eq(child))) {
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

/** A list as one chunk per item, or as a whole where items and lines differ. */
function chunksOf(lines: string[], tokens: Token[], { start, end, nodes }: SourceBlock): Chunk[] {
  const units = unitsOf(nodes)
  const whole = [{ start, end, units }]
  if (!nodes.every((node) => LIST_NODES.has(node.type.name))) return whole
  const items = tokens.filter((t) => t.type === 'list_item_open' && t.map && t.map[0] >= start && t.map[0] < end)
  const level = Math.min(...items.map((t) => t.level))
  const ranges = items.flatMap((t) => (t.level === level && t.map ? [trimBlank(lines, t.map)] : []))
  if (ranges.length !== units.length || ranges[0]?.[0] !== start) return whole
  return units.map((unit, i) => ({ start: ranges[i]?.[0] ?? 0, end: ranges[i]?.[1] ?? 0, units: [unit] }))
}

/** The chunks of `lines`, or null if they do not account for every one of `nodes`. */
export function readChunks(reader: Reader, lines: string[], nodes: PMNode[]): Chunk[] | null {
  const tokens = parseMarkdown(reader.editor, lines.join('')).tokens()
  const loaded = nodes.length === 1 && isEmptyParagraph(nodes[0]) ? [] : nodes
  const blocks = mapBlocks(reader, lines, tokens, loaded)
  return typeof blocks === 'number' ? null : blocks.flatMap((block) => chunksOf(lines, tokens, block))
}
