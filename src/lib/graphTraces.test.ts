import { describe, expect, it } from 'vitest'
import { graphSource, parseGraph, parseGraphSpec } from './graphTraces'
import type { GraphAlgo } from './graphTraces'
import { splitAlgorithm } from '../editor/extensions/AlgorithmBlock'
import { parseFrames, parseLineMap } from './tracePlayer'
import { checkTrace, parseChecks } from './traceInvariants'

const EDGES = 'A-B:4, A-C:1, C-B:2, B-D:1, C-D:5, E-F:2, G'

function run(algo: GraphAlgo, edges = EDGES, start = 'A') {
  const { code, trace } = splitAlgorithm(graphSource({ algo, start, edges }))
  const frames = parseFrames(trace)
  const problems = checkTrace(frames, parseLineMap(trace), code.split('\n').length, parseChecks(trace))
  return { code, trace, frames, problems, last: frames[frames.length - 1]?.vars }
}

describe.each<GraphAlgo>(['bfs', 'dfs', 'dijkstra'])('%s trace', (algo) => {
  it('visits exactly the component of the start and passes its own checks', () => {
    const { last, problems } = run(algo)
    expect(problems).toEqual([])
    expect(last?.visited).toEqual([1, 1, 1, 1, 0, 0, 0])
  })

  it('starts from any node and survives a lone node', () => {
    expect(run(algo, EDGES, 'E').last?.visited).toEqual([0, 0, 0, 0, 1, 1, 0])
    expect(run(algo, 'G', 'G').problems).toEqual([])
  })
})

describe('dijkstra distances', () => {
  it('match the hand-computed shortest paths, null for unreachable', () => {
    expect(run('dijkstra').last?.dist).toEqual([0, 3, 1, 4, null, null, null])
  })

  it('catches a wrong reference', () => {
    const { frames, trace, code } = run('dijkstra')
    const bad = [{ kind: 'reference' as const, var: 'dist', expected: [0, 4, 1, 4, null, null, null] }]
    expect(checkTrace(frames, parseLineMap(trace), code.split('\n').length, bad)).not.toEqual([])
  })
})

describe('traversal order', () => {
  const order = (algo: GraphAlgo) =>
    run(algo, 'A-B, A-C, B-D, C-D').frames.filter((f) => f.at === 'pop').map((f) => f.vars.cur)
  it('bfs goes by level, dfs goes deep first', () => {
    expect(order('bfs')).toEqual([0, 1, 2, 3])
    expect(order('dfs')).toEqual([0, 1, 3, 2, 2])
  })
})

describe('graph text', () => {
  it('reads nodes, weights and lone nodes', () => {
    expect(parseGraph('A-B:2\nB-C, D')).toEqual({ nodes: ['A', 'B', 'C', 'D'], edges: [[0, 1, 2], [1, 2, 1]] })
  })
  it('rejects bad weights, bad tokens, an empty graph and an unknown start', () => {
    expect(() => parseGraph('A-B:-1')).toThrow()
    expect(() => parseGraph('A-B-C')).toThrow()
    expect(() => parseGraph('  ')).toThrow()
    expect(() => graphSource({ algo: 'bfs', start: 'Z', edges: 'A-B' })).toThrow()
  })
  it('round-trips its spec through the trace', () => {
    expect(parseGraphSpec(run('bfs').trace)).toEqual({ algo: 'bfs', start: 'A', edges: EDGES })
  })
})
