import { parseRecords } from './tracePlayer'

export type DpAlgo = 'lcs' | 'knapsack'

export interface DpSpec {
  algo: DpAlgo
  a: string
  b: string
}

export type Cell = [row: number, col: number]
export type Table = (number | null)[][]

type Line = [label: string, text: string]

const CODE: Record<DpAlgo, Line[]> = {
  lcs: [
    ['start', 'lcs(X, Y)'],
    ['init', '  c[i][0] = c[0][j] = 0'],
    ['', '  for i = 1..m, j = 1..n'],
    ['match', '    if X[i] == Y[j]: c[i][j] = c[i-1][j-1] + 1'],
    ['skip', '    else: c[i][j] = max(c[i-1][j], c[i][j-1])'],
    ['done', '  return c[m][n]'],
  ],
  knapsack: [
    ['start', 'knapsack(items, W)'],
    ['init', '  K[0][w] = 0'],
    ['', '  for i = 1..n, w = 0..W'],
    ['skip', '    if wt[i] > w: K[i][w] = K[i-1][w]'],
    ['take', '    else: K[i][w] = max(K[i-1][w], K[i-1][w-wt[i]] + val[i])'],
    ['done', '  return K[n][W]'],
  ],
}

export const DP_ALGOS = Object.keys(CODE) as DpAlgo[]

const MAX_CELLS = 1000

function parseItems(text: string): [number, number][] {
  return text
    .split(',')
    .filter((t) => t.trim())
    .map((t) => {
      const m = /^\s*([1-9]\d*)\s*:\s*(\d+)\s*$/.exec(t)
      if (!m) throw new Error(`"${t.trim()}" is not weight:value (weight at least 1)`)
      return [Number(m[1]), Number(m[2])]
    })
}

function parseCapacity(text: string): number {
  const w = Number(text)
  if (text.trim() === '' || !Number.isInteger(w) || w < 0) throw new Error('capacity must be a whole number')
  return w
}

// Top-down and memoised, so the check does not share logic with the bottom-up fill it checks.
function reference(spec: DpSpec, rows: number, cols: number): number[][] {
  const memo = new Map<number, number>()
  let solve: (i: number, j: number) => number
  if (spec.algo === 'lcs') {
    solve = (i, j) => {
      if (i === 0 || j === 0) return 0
      const key = i * cols + j
      const hit = memo.get(key)
      if (hit !== undefined) return hit
      const v = spec.a[i - 1] === spec.b[j - 1] ? solve(i - 1, j - 1) + 1 : Math.max(solve(i - 1, j), solve(i, j - 1))
      memo.set(key, v)
      return v
    }
  } else {
    const items = parseItems(spec.a)
    solve = (i, w) => {
      if (i === 0) return 0
      const key = i * cols + w
      const hit = memo.get(key)
      if (hit !== undefined) return hit
      const [wt = 0, val = 0] = items[i - 1] ?? []
      const v = wt > w ? solve(i - 1, w) : Math.max(solve(i - 1, w), solve(i - 1, w - wt) + val)
      memo.set(key, v)
      return v
    }
  }
  return Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => solve(i, j)))
}

export function dpSource(spec: DpSpec): string {
  const lines = CODE[spec.algo]
  if (!lines) throw new Error(`unknown algorithm: ${spec.algo}`)
  const lcs = spec.algo === 'lcs'
  const items = lcs ? [] : parseItems(spec.a)
  const rows = (lcs ? spec.a.length : items.length) + 1
  const cols = (lcs ? spec.b.length : parseCapacity(spec.b)) + 1
  if (rows * cols > MAX_CELLS) throw new Error(`table too large (${rows * cols} cells, at most ${MAX_CELLS})`)

  const table: Table = Array.from({ length: rows }, () => Array<number | null>(cols).fill(null))
  for (let i = 0; i < rows; i++) if (lcs) table[i]![0] = 0
  for (let j = 0; j < cols; j++) table[0]![j] = 0

  const records: unknown[] = [{ dp: spec }]
  const emit = (at: string, cell: Cell | null = null, deps: Cell[] = []) => {
    records.push({ at, vars: { table: table.map((r) => [...r]), cell, deps } })
  }
  const map = Object.fromEntries(lines.flatMap(([label], i) => (label ? [[label, i + 1]] : [])))
  records.push({ map })
  records.push({ check: [{ kind: 'reference', var: 'table', expected: reference(spec, rows, cols) }] })

  emit('start')
  emit('init')
  for (let i = 1; i < rows; i++) {
    for (let j = lcs ? 1 : 0; j < cols; j++) {
      const up = table[i - 1]![j]!
      if (lcs) {
        if (spec.a[i - 1] === spec.b[j - 1]) {
          table[i]![j] = table[i - 1]![j - 1]! + 1
          emit('match', [i, j], [[i - 1, j - 1]])
        } else {
          table[i]![j] = Math.max(up, table[i]![j - 1]!)
          emit('skip', [i, j], [[i - 1, j], [i, j - 1]])
        }
      } else {
        const [wt = 0, val = 0] = items[i - 1] ?? []
        if (wt > j) {
          table[i]![j] = up
          emit('skip', [i, j], [[i - 1, j]])
        } else {
          table[i]![j] = Math.max(up, table[i - 1]![j - wt]! + val)
          emit('take', [i, j], [[i - 1, j], [i - 1, j - wt]])
        }
      }
    }
  }
  emit('done')
  return [lines.map(([, text]) => text).join('\n'), '--- trace', ...records.map((r) => JSON.stringify(r))].join('\n')
}

export function parseDpSpec(trace: string): DpSpec | null {
  for (const { dp } of parseRecords(trace)) {
    const d = dp as Partial<DpSpec> | null | undefined
    if (d && typeof d.algo === 'string' && d.algo in CODE && typeof d.a === 'string' && typeof d.b === 'string') {
      return { algo: d.algo as DpAlgo, a: d.a, b: d.b }
    }
  }
  return null
}

export function isTable(v: unknown): v is Table {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((r) => Array.isArray(r) && r.every((x) => x === null || typeof x === 'number'))
  )
}

export function isCells(v: unknown): v is Cell[] {
  return Array.isArray(v) && v.every((c) => Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'number'))
}

export function dpHeaders(spec: DpSpec): { rows: string[]; cols: string[] } {
  if (spec.algo === 'lcs') return { rows: ['', ...spec.a], cols: ['', ...spec.b] }
  const items = parseItems(spec.a)
  return {
    rows: ['', ...items.map(([w, v]) => `${w}:${v}`)],
    cols: Array.from({ length: parseCapacity(spec.b) + 1 }, (_, w) => String(w)),
  }
}
