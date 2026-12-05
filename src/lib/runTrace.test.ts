import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { algorithmFromRun, pythonTraceHarness, stripTraceLines, traceUnsupported } from './runTrace'
import { parseFrames } from './tracePlayer'
import { checkTrace } from './traceInvariants'

const python = spawnSync('python', ['--version']).status === 0

function runHarness(code: string) {
  const r = spawnSync('python', ['-I', '-c', pythonTraceHarness(code)], { encoding: 'utf8' })
  return { stdout: r.stdout, stderr: r.stderr, status: r.status }
}

function framesOf(code: string) {
  const out = algorithmFromRun(code, runHarness(code).stderr)
  if (!out.ok) throw new Error(out.reason)
  return parseFrames(out.source.split('\n--- trace\n')[1] ?? '')
}

describe('traceUnsupported', () => {
  it('accepts python', () => expect(traceUnsupported('python')).toBeNull())
  it.each(['cpp', 'c++', 'c', 'java'])('explains %s', (lang) => {
    expect(traceUnsupported(lang)).toMatch(/Python/)
  })
})

describe('algorithmFromRun', () => {
  const code = 'x = 1\ny = x + 1'
  const frame = (line: number, vars: object) => `@@trace ${JSON.stringify({ line, vars })}`

  it('builds an algorithm block from the trace lines', () => {
    const out = algorithmFromRun(code, `${frame(1, {})}\nnoise\n${frame(2, { x: 1 })}\n`)
    expect(out).toEqual({ ok: true, source: `${code}\n--- trace\n{"line":1,"vars":{}}\n{"line":2,"vars":{"x":1}}` })
  })

  it('says so when the run recorded nothing', () => {
    expect(algorithmFromRun(code, 'Traceback...\n')).toEqual({ ok: false, reason: expect.stringMatching(/no steps/i) })
  })

  it('refuses code that contains the trace marker line', () => {
    expect(algorithmFromRun('a\n--- trace\nb', frame(1, {})).ok).toBe(false)
  })
})

describe('stripTraceLines', () => {
  it('drops only trace lines', () => {
    expect(stripTraceLines('hi\n@@trace {"line":1,"vars":{}}\nbye\n')).toBe('hi\nbye\n')
  })
})

describe.skipIf(!python)('python harness', () => {
  it('records a line per executed line with the variables, and the result plays', () => {
    const code = 'a = [3, 1, 2]\nfor i in range(2):\n    a[i] += 1\nprint("done")'
    const r = runHarness(code)
    expect(r.status).toBe(0)
    expect(r.stdout.trim()).toBe('done')
    const out = algorithmFromRun(code, r.stderr)
    if (!out.ok) throw new Error(out.reason)
    const trace = out.source.split('\n--- trace\n')[1] ?? ''
    const frames = parseFrames(trace)
    expect(frames.map((f) => f.line)).toEqual([1, 2, 3, 2, 3, 2, 4])
    expect(frames[1]?.vars).toEqual({ a: [3, 1, 2] })
    expect(frames[6]?.vars).toMatchObject({ a: [4, 2, 2], i: 1 })
    expect(checkTrace(frames, {}, code.split('\n').length)).toEqual([])
  })

  it('follows calls into functions and hides modules and functions', () => {
    const code = 'import math\ndef f(n):\n    return n * 2\nx = f(4)'
    const frames = framesOf(code)
    expect(frames.map((f) => f.line)).toEqual([1, 2, 4, 3])
    expect(frames[2]?.vars).toEqual({})
    expect(frames[3]?.vars).toEqual({ n: 4 })
  })

  it('stops recording after a step cap and still exits cleanly', () => {
    const code = 'n = 0\nwhile n < 5000:\n    n += 1'
    const r = runHarness(code)
    expect(r.status).toBe(0)
    expect(r.stderr.split('\n').filter((l) => l.startsWith('@@trace ')).length).toBe(2000)
    expect(r.stdout).toMatch(/stopped recording/)
  })

  it('does not choke on values that are not JSON', () => {
    const code = 'x = {1, 2}\ny = float("nan")\nz = object()\nw = 1'
    const frames = framesOf(code)
    expect(frames.at(-1)?.vars).toMatchObject({ x: [1, 2], y: 'nan' })
  })

  it('keeps the error out of the trace when the program fails', () => {
    const r = runHarness('x = 1\nraise ValueError("no")')
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/ValueError/)
  })
})
