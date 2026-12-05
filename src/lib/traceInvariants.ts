import { activeLine, parseRecords } from './tracePlayer'
import type { LineMap, TraceFrame } from './tracePlayer'
import { isTree, keysOf } from './treeTraces'

export type TraceCheck =
  | { kind: 'permutation'; var: string }
  | { kind: 'sorted'; var: string }
  | { kind: 'visited'; var: string }
  | { kind: 'bst'; var: string }
  | { kind: 'reference'; var: string; expected: unknown }

const KINDS = ['permutation', 'sorted', 'visited', 'bst', 'reference']

export function parseChecks(trace: string): TraceCheck[] {
  const out: TraceCheck[] = []
  for (const { check } of parseRecords(trace)) {
    if (!Array.isArray(check)) continue
    for (const c of check) {
      if (typeof c === 'object' && c !== null && KINDS.includes(c.kind) && typeof c.var === 'string') out.push(c as TraceCheck)
    }
  }
  return out
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const canon = (xs: unknown[]) => xs.map((x) => JSON.stringify(x)).sort()

function checkVar(check: TraceCheck, frames: TraceFrame[]): string | null {
  const first = frames[0]?.vars[check.var]
  const last = frames[frames.length - 1]?.vars[check.var]
  const name = check.var
  switch (check.kind) {
    case 'reference':
      return sameJson(last, check.expected) ? null : `${name} ends as ${JSON.stringify(last)}, expected ${JSON.stringify(check.expected)}`
    case 'sorted':
      if (!Array.isArray(last)) return `${name} is not a list at the end`
      return last.every((x, i) => i === 0 || (last[i - 1] as number) <= (x as number)) ? null : `${name} is not sorted at the end`
    case 'permutation':
      if (!Array.isArray(first) || !Array.isArray(last)) return `${name} is not a list`
      return sameJson(canon(first), canon(last)) ? null : `${name} is not a permutation of its starting values`
    case 'bst':
      for (const [i, f] of frames.entries()) {
        const t = f.vars[name]
        if (!isTree(t)) return `${name} is not a tree at step ${i + 1}`
        const ks = keysOf(t)
        if (ks.some((k, j) => j > 0 && (ks[j - 1] ?? 0) >= k)) return `${name} breaks the search-tree order at step ${i + 1}`
      }
      return null
    case 'visited': {
      let prev: unknown[] = []
      for (const [i, f] of frames.entries()) {
        const v = f.vars[name]
        if (!Array.isArray(v)) continue
        if (prev.some((x, j) => x && !v[j])) return `${name} loses a visited entry at step ${i + 1}`
        prev = v
      }
      return null
    }
  }
}

export function checkTrace(frames: TraceFrame[], map: LineMap, lineCount: number, checks: TraceCheck[] = []): string[] {
  const problems: string[] = []
  for (const [i, f] of frames.entries()) {
    if (activeLine(f, map, lineCount) === null) problems.push(`step ${i + 1} has no valid pseudocode line`)
  }
  if (frames.length > 0) {
    for (const c of checks) {
      const p = checkVar(c, frames)
      if (p) problems.push(p)
    }
  }
  return problems
}
