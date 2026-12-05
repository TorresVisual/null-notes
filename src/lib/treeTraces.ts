import { parseRecords } from './tracePlayer'

export type Tree = [key: number, left: Tree, right: Tree] | null

export type TreeOp = 'insert' | 'search' | 'delete' | 'inorder' | 'preorder' | 'postorder'

export interface TreeSpec {
  op: TreeOp
  keys: string
  arg: string
}

interface Node {
  k: number
  l: Node | null
  r: Node | null
}

type Line = [label: string, text: string]

const CODE: Record<TreeOp, Line[]> = {
  insert: [
    ['start', 'insert(T, k)'],
    ['', '  x = root'],
    ['', '  while x is not nil'],
    ['cmp', '    compare k with x.key'],
    ['found', '    if equal: return (already present)'],
    ['', '    x = x.left if k < x.key else x.right'],
    ['place', '  attach k where x is nil'],
    ['done', '  return'],
  ],
  search: [
    ['start', 'search(T, k)'],
    ['', '  x = root'],
    ['', '  while x is not nil'],
    ['cmp', '    compare k with x.key'],
    ['found', '    if equal: return x'],
    ['', '    x = x.left if k < x.key else x.right'],
    ['miss', '  return nil'],
    ['done', '  return'],
  ],
  delete: [
    ['start', 'delete(T, k)'],
    ['', '  x = root'],
    ['', '  while x is not nil'],
    ['cmp', '    compare k with x.key'],
    ['', '    if equal: stop; else x = x.left if k < x.key else x.right'],
    ['miss', '  if x is nil: return (not present)'],
    ['splice', '  if x has < 2 children: replace x by its child'],
    ['successor', '  else: copy the min of x.right into x; remove that min'],
    ['done', '  return'],
  ],
  inorder: [
    ['start', 'inorder(x)'],
    ['', '  if x is nil: return'],
    ['left', '  inorder(x.left)'],
    ['visit', '  visit x'],
    ['right', '  inorder(x.right)'],
    ['done', '  return'],
  ],
  preorder: [
    ['start', 'preorder(x)'],
    ['', '  if x is nil: return'],
    ['visit', '  visit x'],
    ['left', '  preorder(x.left)'],
    ['right', '  preorder(x.right)'],
    ['done', '  return'],
  ],
  postorder: [
    ['start', 'postorder(x)'],
    ['', '  if x is nil: return'],
    ['left', '  postorder(x.left)'],
    ['right', '  postorder(x.right)'],
    ['visit', '  visit x'],
    ['done', '  return'],
  ],
}

export const TREE_OPS = Object.keys(CODE) as TreeOp[]

export function takesKey(op: TreeOp): boolean {
  return op === 'insert' || op === 'search' || op === 'delete'
}

export function isTree(v: unknown): v is Tree {
  return v === null || (Array.isArray(v) && v.length === 3 && typeof v[0] === 'number' && isTree(v[1]) && isTree(v[2]))
}

export function keysOf(t: Tree): number[] {
  return t ? [...keysOf(t[1]), t[0], ...keysOf(t[2])] : []
}

export function parseKeys(text: string): number[] {
  return text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((t) => {
      const n = Number(t)
      if (!Number.isInteger(n)) throw new Error(`"${t}" is not a whole number`)
      return n
    })
}

function put(n: Node | null, k: number): Node {
  if (!n) return { k, l: null, r: null }
  if (k < n.k) n.l = put(n.l, k)
  else if (k > n.k) n.r = put(n.r, k)
  return n
}

const snap = (n: Node | null): Tree => (n ? [n.k, snap(n.l), snap(n.r)] : null)

// Iterative, so the check does not share logic with the recursive walk it checks.
function expectedOrder(t: Tree, op: TreeOp): number[] {
  if (op === 'inorder') return keysOf(t)
  const mirrored = op === 'postorder'
  const out: number[] = []
  const stack: Tree[] = [t]
  while (stack.length) {
    const n = stack.pop()
    if (!n) continue
    out.push(n[0])
    stack.push(...(mirrored ? [n[1], n[2]] : [n[2], n[1]]))
  }
  return mirrored ? out.reverse() : out
}

export function treeSource(spec: TreeSpec): string {
  const lines = CODE[spec.op]
  if (!lines) throw new Error(`unknown operation: ${spec.op}`)
  const base = parseKeys(spec.keys)
  let key = 0
  if (takesKey(spec.op)) {
    const given = parseKeys(spec.arg)
    const [only] = given
    if (given.length !== 1 || only === undefined) throw new Error(`${spec.op} needs exactly one key`)
    key = only
  }
  let root: Node | null = null
  for (const k of base) root = put(root, k)

  const walking = !takesKey(spec.op)
  const out: number[] = []
  const records: unknown[] = [{ tree: spec }]
  const emit = (at: string, cur: number | null = null) => {
    const tree = snap(root)
    const vars: Record<string, unknown> = { tree, keys: keysOf(tree), cur }
    if (walking) vars.out = [...out]
    records.push({ at, vars })
  }
  const map = Object.fromEntries(lines.flatMap(([label], i) => (label ? [[label, i + 1]] : [])))
  records.push({ map })

  const set = new Set(base)
  if (spec.op === 'insert') set.add(key)
  if (spec.op === 'delete') set.delete(key)
  const checks: unknown[] = [
    { kind: 'bst', var: 'tree' },
    { kind: 'reference', var: 'keys', expected: [...set].sort((a, b) => a - b) },
  ]
  if (walking) checks.push({ kind: 'reference', var: 'out', expected: expectedOrder(snap(root), spec.op) })
  records.push({ check: checks })

  const replace = (parent: Node | null, child: Node, by: Node | null) => {
    if (!parent) root = by
    else if (parent.l === child) parent.l = by
    else parent.r = by
  }
  const walk = (n: Node | null) => {
    if (!n) return
    const visit = () => {
      out.push(n.k)
      emit('visit', n.k)
    }
    if (spec.op === 'preorder') visit()
    emit('left', n.k)
    walk(n.l)
    if (spec.op === 'inorder') visit()
    emit('right', n.k)
    walk(n.r)
    if (spec.op === 'postorder') visit()
  }

  emit('start')
  if (walking) walk(root)
  else {
    let x = root
    let parent: Node | null = null
    while (x) {
      emit('cmp', x.k)
      if (key === x.k) break
      parent = x
      x = key < x.k ? x.l : x.r
    }
    if (spec.op === 'insert') {
      if (x) emit('found', x.k)
      else {
        const n: Node = { k: key, l: null, r: null }
        if (!parent) root = n
        else if (key < parent.k) parent.l = n
        else parent.r = n
        emit('place', key)
      }
    } else if (!x) emit('miss')
    else if (spec.op === 'search') emit('found', x.k)
    else if (x.l && x.r) {
      let s = x.r
      let sp = x
      while (s.l) {
        sp = s
        s = s.l
      }
      x.k = s.k
      replace(sp, s, s.r)
      emit('successor', x.k)
    } else {
      replace(parent, x, x.l ?? x.r)
      emit('splice', key)
    }
  }
  emit('done')
  return [lines.map(([, text]) => text).join('\n'), '--- trace', ...records.map((r) => JSON.stringify(r))].join('\n')
}

export function parseTreeSpec(trace: string): TreeSpec | null {
  for (const { tree } of parseRecords(trace)) {
    const t = tree as Partial<TreeSpec> | null | undefined
    if (t && typeof t.op === 'string' && t.op in CODE && typeof t.keys === 'string' && typeof t.arg === 'string') {
      return { op: t.op as TreeOp, keys: t.keys, arg: t.arg }
    }
  }
  return null
}
