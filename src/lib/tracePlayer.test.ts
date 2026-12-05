import { describe, expect, it } from 'vitest'
import { activeLine, initPlayer, parseFrames, parseLineMap, playerReducer } from './tracePlayer'

describe('parseFrames', () => {
  it('reads one frame per line and skips malformed ones', () => {
    const frames = parseFrames('{"line":1,"vars":{"i":1}}\nnope\n\n{"line":2}\n{"vars":{}}\n3')
    expect(frames).toEqual([
      { line: 1, vars: { i: 1 } },
      { line: 2, vars: {} },
    ])
  })
})

describe('line maps', () => {
  const trace = '{"map":{"swap":4,"loop":2,"bad":"x"}}\n{"at":"loop","vars":{"i":0}}\n{"at":"swap"}\n{"at":"gone"}\n{"line":3}'

  it('reads the map record and keeps frames addressed by label', () => {
    expect(parseLineMap(trace)).toEqual({ swap: 4, loop: 2 })
    expect(parseFrames(trace).map((f) => f.at ?? f.line)).toEqual(['loop', 'swap', 'gone', 3])
  })

  it('resolves a frame to a code line, or null when unmapped or out of range', () => {
    const map = parseLineMap(trace)
    const [loop, swap, gone, direct] = parseFrames(trace)
    expect(activeLine(loop, map, 5)).toBe(2)
    expect(activeLine(swap, map, 5)).toBe(4)
    expect(activeLine(gone, map, 5)).toBeNull()
    expect(activeLine(direct, map, 5)).toBe(3)
    expect(activeLine(swap, map, 3)).toBeNull()
    expect(activeLine(undefined, map, 3)).toBeNull()
  })

  it('returns an empty map when there is none', () => {
    expect(parseLineMap('{"line":1}\nnope')).toEqual({})
  })
})

describe('playerReducer', () => {
  const run = (count: number, ...actions: Parameters<typeof playerReducer>[1][]) =>
    actions.reduce(playerReducer, initPlayer(count))

  it('steps and scrubs a trace of N frames within bounds', () => {
    expect(run(5, { type: 'step', by: 1 }, { type: 'step', by: 1 }).index).toBe(2)
    expect(run(5, { type: 'step', by: -1 }).index).toBe(0)
    expect(run(5, { type: 'step', by: 99 }).index).toBe(4)
    expect(run(5, { type: 'seek', to: 3 }).index).toBe(3)
    expect(run(5, { type: 'seek', to: -2 }).index).toBe(0)
    expect(run(5, { type: 'seek', to: 9 }).index).toBe(4)
  })

  it('plays to the end then stops, and replays from the start', () => {
    let s = run(3, { type: 'play' })
    expect(s.playing).toBe(true)
    s = playerReducer(playerReducer(s, { type: 'tick' }), { type: 'tick' })
    expect(s).toMatchObject({ index: 2, playing: false })
    expect(playerReducer(s, { type: 'play' })).toMatchObject({ index: 0, playing: true })
  })

  it('pauses, changes speed, and ignores play on an empty trace', () => {
    expect(run(3, { type: 'play' }, { type: 'pause' }).playing).toBe(false)
    expect(run(3, { type: 'speed', value: 4 }).speed).toBe(4)
    expect(run(0, { type: 'play' }).playing).toBe(false)
  })

  it('clamps the position when the trace shrinks', () => {
    expect(run(5, { type: 'seek', to: 4 }, { type: 'load', count: 2 }).index).toBe(1)
  })
})
