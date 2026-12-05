import { describe, expect, it } from 'vitest'
import { scorePrediction } from './predictStep'
import type { TraceFrame } from './tracePlayer'

const frames: TraceFrame[] = [
  { line: 1, vars: { i: 0, a: [3, 1, 2], done: false } },
  { line: 2, vars: { i: 1, a: [1, 3, 2], done: false } },
]

describe('scorePrediction', () => {
  it('scores the share of next-frame variables guessed exactly', () => {
    expect(scorePrediction(frames, 0, { i: '1', a: '[1,3,2]', done: 'false' })).toBe(1)
    expect(scorePrediction(frames, 0, { i: '1', a: '[3,1,2]', done: 'false' })).toBeCloseTo(2 / 3)
    expect(scorePrediction(frames, 0, {})).toBe(0)
  })

  it('compares values, not spelling, and accepts bare words as strings', () => {
    expect(scorePrediction(frames, 0, { i: ' 1 ', a: '[1, 3, 2]', done: 'false' })).toBe(1)
    const named: TraceFrame[] = [{ line: 1, vars: { s: 'x' } }, { line: 2, vars: { s: 'y' } }]
    expect(scorePrediction(named, 0, { s: 'y' })).toBe(1)
    expect(scorePrediction(named, 0, { s: '"y"' })).toBe(1)
  })

  it('has no next frame to predict from the last one', () => {
    expect(scorePrediction(frames, 1, { i: '1' })).toBeNull()
  })
})
