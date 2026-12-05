import { describe, expect, it } from 'vitest'
import { SORTS, sortSource } from './sortTraces'
import { splitAlgorithm } from '../editor/extensions/AlgorithmBlock'
import { activeLine, parseFrames, parseLineMap } from './tracePlayer'
import { checkTrace, parseChecks } from './traceInvariants'

const inputs = [[], [1], [2, 1], [5, 2, 4, 2, 9, 1], [1, 2, 3, 4], [4, 3, 2, 1], [3, 3, 3]]

describe.each(Object.keys(SORTS))('%s sort trace', (name) => {
  it.each(inputs)('sorts %j into a permutation and passes its own checks', (...input) => {
    const { code, trace } = splitAlgorithm(sortSource(name, input))
    const frames = parseFrames(trace)
    const last = frames[frames.length - 1]?.vars.a
    expect(last).toEqual([...input].sort((x, y) => x - y))
    expect(parseChecks(trace).map((c) => c.kind)).toEqual(['permutation', 'sorted'])
    expect(checkTrace(frames, parseLineMap(trace), code.split('\n').length, parseChecks(trace))).toEqual([])
  })

  it('maps every frame to a pseudocode line and highlights compares and swaps', () => {
    const { code, trace } = splitAlgorithm(sortSource(name, [3, 1, 2]))
    const frames = parseFrames(trace)
    const map = parseLineMap(trace)
    for (const f of frames) expect(activeLine(f, map, code.split('\n').length)).not.toBeNull()
    expect(frames.some((f) => Array.isArray(f.vars.compare))).toBe(true)
    expect(frames.some((f) => Array.isArray(f.vars.swap))).toBe(true)
  })
})

describe('sortSource', () => {
  it('rejects an unknown sort', () => {
    expect(() => sortSource('bogo', [1])).toThrow()
  })
})
