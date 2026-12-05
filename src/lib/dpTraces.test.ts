import { describe, expect, it } from 'vitest'
import { dpSource, parseDpSpec } from './dpTraces'
import type { DpSpec } from './dpTraces'
import { splitAlgorithm } from '../editor/extensions/AlgorithmBlock'
import { parseFrames, parseLineMap } from './tracePlayer'
import { checkTrace, parseChecks } from './traceInvariants'

const LCS: DpSpec = { algo: 'lcs', a: 'ABCBDAB', b: 'BDCABA' }
const KNAP: DpSpec = { algo: 'knapsack', a: '1:1, 3:4, 4:5, 5:7', b: '7' }

function run(spec: DpSpec) {
  const { code, trace } = splitAlgorithm(dpSource(spec))
  const frames = parseFrames(trace)
  const problems = checkTrace(frames, parseLineMap(trace), code.split('\n').length, parseChecks(trace))
  return { trace, frames, problems, last: frames[frames.length - 1]?.vars }
}

describe('final table', () => {
  it.each([LCS, KNAP])('$algo passes its checks against the reference', (spec) => {
    expect(run(spec).problems).toEqual([])
  })

  it('LCS ends at the known length and fills every cell', () => {
    const table = run(LCS).last?.table as (number | null)[][]
    expect(table[7]?.[6]).toBe(4)
    expect(table.flat().every((v) => v !== null)).toBe(true)
  })

  it('knapsack ends at the known best value', () => {
    const table = run(KNAP).last?.table as number[][]
    expect(table[4]?.[7]).toBe(9)
  })

  it('handles an empty string', () => {
    const r = run({ algo: 'lcs', a: '', b: 'AB' })
    expect(r.problems).toEqual([])
    expect(r.last?.table).toEqual([[0, 0, 0]])
  })
})

describe('dependencies', () => {
  const at = (spec: DpSpec, i: number, j: number) =>
    run(spec).frames.find((f) => (f.vars.cell as number[] | null)?.[0] === i && (f.vars.cell as number[])[1] === j)

  it('LCS: a match depends on the diagonal, a miss on up and left', () => {
    expect(at({ algo: 'lcs', a: 'AB', b: 'AB' }, 1, 1)?.vars.deps).toEqual([[0, 0]])
    expect(at({ algo: 'lcs', a: 'AB', b: 'AB' }, 1, 2)?.vars.deps).toEqual([[0, 2], [1, 1]])
  })

  it('knapsack: a fitting item depends on leaving it and taking it', () => {
    expect(at(KNAP, 2, 3)?.vars.deps).toEqual([[1, 3], [1, 0]])
    expect(at(KNAP, 2, 2)?.vars.deps).toEqual([[1, 2]])
  })

  it.each([LCS, KNAP])('$algo: every dependency is already filled when its cell is', (spec) => {
    for (const f of run(spec).frames) {
      const table = f.vars.table as (number | null)[][]
      for (const [i = 0, j = 0] of (f.vars.deps as number[][]) ?? []) expect(table[i]?.[j]).not.toBeNull()
    }
  })
})

describe('spec round trip and bad input', () => {
  it('reads the spec back from the trace', () => {
    expect(parseDpSpec(run(KNAP).trace)).toEqual(KNAP)
  })

  it('rejects malformed items and capacity', () => {
    expect(() => dpSource({ ...KNAP, a: '2-3' })).toThrow('weight:value')
    expect(() => dpSource({ ...KNAP, b: 'x' })).toThrow('capacity')
    expect(() => dpSource({ ...KNAP, b: '5000' })).toThrow('too large')
  })
})
