import { describe, expect, it } from 'vitest'
import { checkTrace, parseChecks } from './traceInvariants'
import { parseFrames, parseLineMap } from './tracePlayer'

const run = (trace: string, lineCount = 5) =>
  checkTrace(parseFrames(trace), parseLineMap(trace), lineCount, parseChecks(trace))

const good = [
  '{"check":[{"kind":"permutation","var":"A"},{"kind":"sorted","var":"A"},{"kind":"reference","var":"A","expected":[1,2,3]}]}',
  '{"line":1,"vars":{"A":[3,1,2]}}',
  '{"line":2,"vars":{"A":[1,3,2]}}',
  '{"line":3,"vars":{"A":[1,2,3]}}',
]

describe('checkTrace', () => {
  it('passes a correct trace', () => {
    expect(run(good.join('\n'))).toEqual([])
  })

  it('fails a corrupted trace', () => {
    const bad = [...good.slice(0, 3), '{"line":3,"vars":{"A":[1,2,9]}}'].join('\n')
    expect(run(bad)).toEqual([
      'A is not a permutation of its starting values',
      'A ends as [1,2,9], expected [1,2,3]',
    ])
    expect(run([...good.slice(0, 3), '{"line":3,"vars":{"A":[2,1,3]}}'].join('\n'))).toContain('A is not sorted at the end')
  })

  it('fails a step with an out-of-range or unmapped line', () => {
    expect(run('{"line":9,"vars":{}}\n{"line":0}\n{"at":"x"}')).toEqual([
      'step 1 has no valid pseudocode line',
      'step 2 has no valid pseudocode line',
      'step 3 has no valid pseudocode line',
    ])
  })

  it('fails a visited set that loses an entry', () => {
    const t = '{"check":[{"kind":"visited","var":"v"}]}\n{"line":1,"vars":{"v":[false,true]}}\n{"line":2,"vars":{"v":[false,false]}}'
    expect(run(t)).toEqual(['v loses a visited entry at step 2'])
  })
})
