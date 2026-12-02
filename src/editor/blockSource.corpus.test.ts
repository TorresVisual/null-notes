// The gate for the safety rule (TorresVisual/null-ide#172, measured first in
// #159): edit every block of every tracked `.md` file of a repository and fail
// on any byte that changes outside it. There is no skip list: a file fails
// until the editor is fixed.
//   NULL_NOTES_BLOCK_CORPUS=<repo> NULL_NOTES_BLOCK_REPORT=<file.json> npx vitest run blockSource.corpus
// NULL_NOTES_BLOCK_SHARD=2/8 measures every eighth file starting at the third:
// a large corpus needs several processes. The report is rewritten after every
// file, so a crashed run keeps what it measured.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import MarkdownIt from 'markdown-it'
import type { Node as PMNode } from '@tiptap/pm/model'
import { afterEach, describe, expect, it } from 'vitest'
import { splitFrontmatter } from '../lib/frontmatter'
import { childrenOf, definitionsOf, linesOf, mapBlocks, parseMarkdown, parseSlice, serializeNodes, type SourceBlock } from './blockMap'
import { openNote as openSaved } from './blockSourceHarness'
import { roundTrip } from './extensions/roundTripHarness'

const CORPUS = process.env.NULL_NOTES_BLOCK_CORPUS
const REPORT = process.env.NULL_NOTES_BLOCK_REPORT
const [SHARD = 0, SHARDS = 1] = (process.env.NULL_NOTES_BLOCK_SHARD ?? '0/1').split('/').map(Number)

type Kind =
  | 'crash'
  | 'open changes bytes'
  | 'caret visit changes bytes'
  | 'edit not saved'
  | 'source-only block was changed'
  | 'file not mapped'
  | 'block shares its source with others'
  | 'list items not matched'
  | 'bytes changed outside the block'
  | 'another block reads back differently'
  | 'edited block loses or changes text'
  | 'edited block changes structure'
  | 'rewriting the block changes what it renders to'

interface Failure {
  file: string
  line: number
  kind: Kind
  block: string
  detail: string
}

/** One thing the issue calls a block: a top-level block, or a single list item. */
interface Unit {
  /** Index of the top-level editor node. */
  index: number
  /** Position of the node inside the document. */
  pos: number
  node: PMNode
  /** Characters `[from, to)` of the file this edit may change; null if unknown. */
  range: [number, number] | null
  line: number
  /** Index of the source block, and how many editor blocks share it. */
  block: number
  shared: number
}

const failures: Failure[] = []
const done: string[] = []
const totals = { files: 0, roundTripChanged: 0, units: 0, listItems: 0, sourceBlocks: 0, sourceOnly: 0 }

const LISTS = ['bulletList', 'orderedList', 'taskList']
// Source blocks re-parsed on each side of the edited one. Re-parsing the whole
// file after every edit grows with the square of its size.
const NEIGHBOURS = 3
// Plain markdown-it: an oracle that shares no code with the editor.
const PLAIN = new MarkdownIt({ html: true })

/** The saved note, with the source blocks the measurement compares against. */
function openNote(content: string) {
  const note = openSaved(content)
  const { editor, body } = note
  const reader = { editor, definitions: definitionsOf(editor, body) }
  const lines = linesOf(body)
  const parsed = parseMarkdown(editor, body)
  const found = mapBlocks(reader, lines, parsed.tokens(), parsed.nodes)
  const blocks: SourceBlock[] =
    typeof found === 'number' ? [{ start: 0, end: lines.length, nodes: parsed.nodes }] : found
  return {
    ...note,
    lines,
    blocks,
    definitions: reader.definitions,
    unmappedAt: typeof found === 'number' ? found : null,
    parseSlice: (markdown: string) => parseSlice(reader, markdown),
    serialize: (nodes: PMNode[]) => serializeNodes(editor, nodes),
  }
}

type OpenNote = ReturnType<typeof openNote>

function offsetsOf(note: OpenNote): number[] {
  const offsets = [note.frontmatter.length]
  for (const line of note.lines) offsets.push((offsets.at(-1) ?? 0) + line.length)
  return offsets
}

/** The first textblock belonging to the node itself (not to a nested list). */
function textblockIn(node: PMNode, pos: number): { node: PMNode; pos: number } | null {
  if (node.isTextblock) return { node, pos }
  let offset = pos + 1
  for (const child of childrenOf(node)) {
    if (!LISTS.includes(child.type.name)) {
      const found = textblockIn(child, offset)
      if (found) return found
    }
    offset += child.nodeSize
  }
  return null
}

function unitsOf(note: OpenNote, content: string): Unit[] {
  const offsets = offsetsOf(note)
  const rangeOf = (start: number, end: number): [number, number] => {
    while (end > start && !note.lines[end - 1]?.trim()) end--
    const to = offsets[end] ?? content.length
    const newline = note.lines[end - 1]?.match(/\r?\n$/)?.[0].length ?? 0
    return [offsets[start] ?? 0, to - newline]
  }
  const tokens = PLAIN.parse(note.lines.join(''), {})
  const doc = childrenOf(note.editor.state.doc)
  const units: Unit[] = []
  let pos = 0
  let index = 0
  const itemsIn = (node: PMNode, at: number) => {
    const items: { node: PMNode; pos: number }[] = []
    node.descendants((child, offset) => {
      if (child.type.name === 'listItem' || child.type.name === 'taskItem') items.push({ node: child, pos: at + 1 + offset })
    })
    return items
  }
  for (const [blockIndex, block] of note.blocks.entries()) {
    // A list mixing tasks and bullets is one source block but several editor lists.
    const allLists = block.nodes.every((n) => LISTS.includes(n.type.name))
    const opens = tokens.filter((t) => t.type === 'list_item_open' && t.map && t.map[0] >= block.start && t.map[0] < block.end)
    const itemCount = block.nodes.reduce((n, node) => n + itemsIn(node, 0).length, 0)
    let seen = 0
    for (const node of block.nodes) {
      const shared = { index, block: blockIndex, shared: allLists ? 1 : block.nodes.length }
      if (!LISTS.includes(node.type.name)) {
        // A block without text is deleted by the edit, line ending included.
        // The last block takes the blank lines above it too, so no separator is left dangling.
        let first = block.start
        if (block.end >= note.lines.length) while (first > 0 && !note.lines[first - 1]?.trim()) first--
        const range: [number, number] = textblockIn(node, pos)
          ? rangeOf(block.start, block.end)
          : [offsets[first] ?? 0, offsets[block.end] ?? content.length]
        units.push({ ...shared, pos, node, line: block.start + 1, range })
      } else {
        for (const item of itemsIn(node, pos)) {
          const map = opens.length === itemCount ? opens[seen]?.map : null
          seen++
          const nested = map
            ? tokens.find((t) => /_list_open$/.test(t.type) && t.map && t.map[0] > map[0] && t.map[0] < map[1])?.map
            : null
          units.push({
            ...shared,
            pos: item.pos,
            node: item.node,
            line: map ? map[0] + 1 : block.start + 1,
            range: map ? rangeOf(map[0], nested ? nested[0] : map[1]) : null,
          })
        }
      }
      pos += doc[index]?.nodeSize ?? 0
      index++
    }
  }
  return units
}

function focus(note: OpenNote, type: 'focus' | 'blur') {
  note.editor.view.dom.dispatchEvent(new FocusEvent(type))
}

/** Whether the text an edit of the unit would go to is in a source-only block. */
function sourceOnly(note: OpenNote, unit: Unit): boolean {
  const dom = note.editor.view.nodeDOM(textblockIn(unit.node, unit.pos)?.pos ?? unit.pos)
  const element = dom instanceof Element ? dom : dom?.parentElement
  return !!element?.closest('[data-source-only]')
}

/** Click into the block, type an `x` at the end of its text (delete it if it has none), click away. */
function edit(note: OpenNote, unit: Unit) {
  const { editor } = note
  const target = textblockIn(unit.node, unit.pos)
  if (!target) {
    editor.view.dispatch(editor.state.tr.delete(unit.pos, unit.pos + unit.node.nodeSize))
    return
  }
  // Caret first: focusing expands the links of the line the caret is on, which
  // would shift `target.pos` if that line came before the target.
  editor.commands.setTextSelection(target.pos + 1)
  focus(note, 'focus')
  // Entering a line with links expands them, so measure the block again.
  const now = editor.state.doc.nodeAt(target.pos)
  if (!now) throw new Error('the block moved when the caret entered it')
  const typed = editor.schema.text(now.childCount ? ' x' : 'x')
  editor.view.dispatch(editor.state.tr.insert(target.pos + now.nodeSize - 1, typed))
  focus(note, 'blur')
}

function difference(a: string, b: string): string {
  let from = 0
  while (from < a.length && a[from] === b[from]) from++
  const start = Math.max(0, from - 30)
  return `${JSON.stringify(a.slice(start, from + 60))} -> ${JSON.stringify(b.slice(start, from + 60))}`
}

/** HTML with the differences that are only layout removed. */
function rendered(markdown: string): string {
  return PLAIN.render(markdown)
    .replace(/\s+/g, ' ')
    // Only around block tags: a space between two inline elements is content.
    .replace(/ ?(<\/?(?:p|ul|ol|li|table|thead|tbody|tr|th|td|blockquote|div|pre|h[1-6]|hr)\b[^>]*>) ?/g, '$1')
    // A loose and a tight list differ only in these paragraph tags.
    .replace(/<\/p>(<(?:ul|ol|pre|blockquote|table|div)\b)/g, '$1')
    .replace(/(<\/(?:ul|ol|pre|blockquote|table|div)>)<p>/g, '$1')
    .replace(/<li><p>/g, '<li>')
    .replace(/<\/p><\/li>/g, '</li>')
    .trim()
}

/** What re-serialising a block costs, judged on its rendered HTML, worst first. */
function damage(before: string, after: string): string {
  const links = (html: string) => [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]).sort().join(' ')
  const text = (html: string) => html.replace(/<[^>]+>/g, '')
  if (links(before) !== links(after)) return 'link or image changed'
  if (text(before).replace(/\s/g, '') !== text(after).replace(/\s/g, '')) return 'text changed'
  if (text(before) !== text(after)) return 'space changed'
  if (before.includes('<ol start=') && !after.includes('<ol start=')) return 'list start number lost'
  return 'formatting or structure changed'
}

async function measure(file: string, content: string) {
  const note = openNote(content)
  const fail = (kind: Kind, line: number, block: string, detail = '') => failures.push({ file, line, kind, block, detail })
  try {
    const opened = note.save()
    if (opened !== content) fail('open changes bytes', 0, 'file', difference(content, String(opened)))
    const initial = note.editor.state
    const units = unitsOf(note, content)
    totals.units += units.length
    totals.listItems += units.filter((u) => u.node.type.name.endsWith('Item')).length

    if (note.unmappedAt !== null) {
      for (const unit of units) fail('file not mapped', unit.line, unit.node.type.name)
      const at = note.unmappedAt
      fail('file not mapped', at + 1, '(first unmatched line)', JSON.stringify(note.lines.slice(at, at + 3).join('')))
      return
    }

    // What an edited block would lose, whatever the edit.
    totals.sourceBlocks += note.blocks.length
    const { definitions } = note
    let top = 0
    for (const block of note.blocks) {
      let locked = false
      for (let i = 0; i < block.nodes.length; i++, top++) {
        const pos = childrenOf(initial.doc).slice(0, top).reduce((sum, node) => sum + node.nodeSize, 0)
        const dom = note.editor.view.nodeDOM(pos)
        locked ||= dom instanceof Element && (dom.matches('[data-source-only]') || !!dom.querySelector('[data-source-only]'))
      }
      // The saver never rewrites a source-only block.
      if (locked) continue
      const source = note.lines.slice(block.start, block.end).join('')
      const before = rendered(definitions + source)
      const after = rendered(definitions + note.serialize(block.nodes))
      if (before !== after) {
        const kinds = block.nodes.map((n) => n.type.name).join('+')
        fail('rewriting the block changes what it renders to', block.start + 1, kinds, `${damage(before, after)}: ${difference(before, after)}`)
      }
    }

    focus(note, 'focus')
    note.editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock) note.editor.commands.setTextSelection(pos + 1)
    })
    focus(note, 'blur')
    const visited = note.save()
    if (visited !== content) fail('caret visit changes bytes', 0, 'file', difference(content, String(visited)))

    const offsets = offsetsOf(note)
    for (const unit of units) {
      const block = unit.node.type.name
      // Timers and observers only release memory when the test yields.
      await new Promise((resolve) => setTimeout(resolve))
      note.editor.view.updateState(initial)
      try {
        // A deletion is allowed there; typing must leave the file as it is.
        if (textblockIn(unit.node, unit.pos) && sourceOnly(note, unit)) {
          totals.sourceOnly++
          edit(note, unit)
          if (note.save() !== content) fail('source-only block was changed', unit.line, block)
          continue
        }
        edit(note, unit)
        const saved = note.save()
        // Without this an edit that never reached the file would pass every check.
        if (saved === null || saved === content) {
          fail('edit not saved', unit.line, block)
          continue
        }
        if (unit.shared > 1) fail('block shares its source with others', unit.line, block)
        if (!unit.range) {
          fail('list items not matched', unit.line, block)
          continue
        }
        const [from, to] = unit.range
        const head = content.slice(0, from)
        const tail = content.slice(to)
        if (!saved.startsWith(head) || !saved.endsWith(tail) || saved.length < head.length + tail.length) {
          fail('bytes changed outside the block', unit.line, block, difference(content, saved))
          continue
        }

        const first = Math.max(0, unit.block - NEIGHBOURS)
        const last = Math.min(note.blocks.length - 1, unit.block + NEIGHBOURS)
        const nodesIn = (from_: number, to_: number) => note.blocks.slice(from_, to_).reduce((n, b) => n + b.nodes.length, 0)
        const skipped = nodesIn(0, first)
        const deleted = !textblockIn(unit.node, unit.pos)
        const count = nodesIn(first, last + 1) - (deleted && !block.endsWith('Item') ? 1 : 0)
        const expected = childrenOf(note.editor.state.doc).slice(skipped, skipped + count)
        const sliceFrom = offsets[note.blocks[first]?.start ?? 0] ?? 0
        const sliceTo = saved.length - (content.length - (offsets[note.blocks[last]?.end ?? 0] ?? content.length))
        const reopened = note.parseSlice(saved.slice(sliceFrom, sliceTo))
        const at = unit.index - skipped
        const same = (a: PMNode | undefined, b: PMNode | undefined) => !!a && !!b && a.eq(b)
        const rest = expected.slice(deleted ? at : at + 1)
        const outsideHolds =
          expected.slice(0, at).every((node, i) => same(node, reopened[i])) &&
          rest.every((node, i) => same(node, reopened[reopened.length - rest.length + i]))
        if (!outsideHolds) {
          fail('another block reads back differently', unit.line, block, difference(content, saved))
        } else if (!deleted) {
          const wanted = expected[at]
          const got = reopened[at]
          if (!same(wanted, got) || reopened.length !== expected.length) {
            const text = (n: PMNode | undefined) => n?.textBetween(0, n.content.size, '\n', '\n') ?? ''
            const kind = text(wanted) === text(got) ? 'edited block changes structure' : 'edited block loses or changes text'
            fail(kind, unit.line, block, difference(text(wanted), text(got)))
          }
        }
      } catch (error) {
        fail('crash', unit.line, block, String(error))
      }
    }
  } finally {
    note.editor.destroy()
  }
}

describe.skipIf(!CORPUS)('block-preserving save over a repository (NULL_NOTES_BLOCK_CORPUS)', () => {
  const files = CORPUS
    ? execFileSync('git', ['-C', CORPUS, 'ls-files', '-z', '*.md'], { encoding: 'utf-8' })
        .split('\0')
        .filter(Boolean)
        // Largest first, so the shards get comparable work.
        .map((file) => ({ file, size: statSync(join(CORPUS, file)).size }))
        .sort((a, b) => b.size - a.size || a.file.localeCompare(b.file))
        .filter((_, i) => i % SHARDS === SHARD)
        .map(({ file }) => file)
    : []

  it.each(files)(
    '%s',
    async (file) => {
      const content = readFileSync(join(CORPUS as string, file), 'utf-8')
      totals.files++
      // For comparison: today's load-and-save, ignoring the final newline.
      const { body } = splitFrontmatter(content)
      if (roundTrip(body).trimEnd() !== body.replace(/\r\n/g, '\n').trimEnd()) totals.roundTripChanged++
      try {
        await measure(file, content)
      } catch (error) {
        failures.push({ file, line: 0, kind: 'crash', block: 'file', detail: String(error) })
      }
      done.push(file)
      const own = failures.filter((f) => f.file === file)
      const shown = own.slice(0, 5).map((f) => `line ${f.line} ${f.block}: ${f.kind} ${f.detail}`)
      expect(own, `${own.length} failing edits\n${shown.join('\n')}`).toEqual([])
    },
    // A 200 kB note takes the better part of an hour.
    7_200_000,
  )

  afterEach(() => {
    if (REPORT) writeFileSync(REPORT, JSON.stringify({ totals, done, failures }))
  })
})
