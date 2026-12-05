import { describe, expect, it } from 'vitest'
import { runStepLang, StepLangError } from './stepLang'

const lines = (src: string, globals: Record<string, unknown> = {}, entry = 'main()') =>
  runStepLang(src, globals, entry).map((f) => f.line)

const BUBBLE = `
proc bubble(A):
    n = len(A)  # 2
    for i = 1 to n - 1:  # 3
        for j = 1 to n - i:  # 4
            if A[j] > A[j + 1]:  # 5
                swap(A, j, j + 1)  # 6
    return A  # 7
`

describe('running a program', () => {
  it('sorts and records vars after each line', () => {
    const frames = runStepLang(BUBBLE, { A: [3, 1, 2] }, 'bubble(A)')
    expect(frames.at(-1)?.vars.A).toEqual([1, 2, 3])
    expect(frames[0]).toEqual({ line: 2, vars: { A: [3, 1, 2], n: 3 } })
  })

  it('does not mutate the caller input or earlier frames', () => {
    const input = { A: [2, 1] }
    const frames = runStepLang(BUBBLE, input, 'bubble(A)')
    expect(input.A).toEqual([2, 1])
    expect(frames[0]?.vars.A).toEqual([2, 1])
  })

  it('supports recursion, elif/else and short-circuit', () => {
    const src = `
proc fib(n):
    if n < 2:  # 2
        return n  # 3
    else:
        return fib(n - 1) + fib(n - 2)  # 5
proc main():
    r = fib(6)  # 7
    ok = r == 8 or 1 / 0 == 1  # 8
`
    expect(runStepLang(src, {}, 'main()').at(-1)?.vars).toMatchObject({ r: 8, ok: true })
  })

  it('hides named inputs from the vars', () => {
    const f = runStepLang('proc main():\n    x = G[1]  # 2', { G: [5] }, 'main()', { hidden: ['G'] })
    expect(f[0]?.vars).toEqual({ x: 5 })
  })

  it('reports a runtime error as a StepLangError', () => {
    expect(() => runStepLang('proc main():\n    x = y  # 2', {}, 'main()')).toThrow('undefined variable y')
    expect(() => runStepLang('proc main():\n    x = [1][2]  # 2', {}, 'main()')).toThrow('out of range')
    expect(() => runStepLang('x = = 1', {}, 'main()')).toThrow(StepLangError)
  })
})

describe('conventions', () => {
  it('collapses consecutive steps on the same line into one, keeping the last vars', () => {
    const src = `
proc main():
    i = 0  # 2
    while i < 3:  # 3
        i = i + 1  # 4
    x = 1  # 4
    y = 2  # 4
`
    const f = runStepLang(src, {}, 'main()')
    expect(f.map((s) => s.line)).toEqual([2, 3, 4, 3, 4, 3, 4, 3, 4])
    expect(f.at(-1)?.vars).toEqual({ i: 3, x: 1, y: 2 })
  })

  it('records a call line once, after the call returned, following the callee lines', () => {
    const src = `
proc inc(x):
    y = x + 1  # 2
    return y  # 3
proc main():
    a = inc(1)  # 5
`
    expect(lines(src)).toEqual([2, 3, 5])
  })

  it('runs a for header once per iteration with the loop variable set, and leaves it at the last value', () => {
    const src = `
proc main():
    for i = 1 to 3:  # 2
        s = i  # 3
    t = i  # 4
`
    const f = runStepLang(src, {}, 'main()')
    expect(f.map((s) => [s.line, s.vars.i])).toEqual([[2, 1], [3, 1], [2, 2], [3, 2], [2, 3], [3, 3], [4, 3]])
  })

  it('leaves the loop variable unset after an empty loop, and records no header', () => {
    expect(lines('proc main():\n    for i = 3 to 1:  # 2\n        s = i  # 3\n    t = 0  # 4')).toEqual([4])
  })

  it('records a while header on every check, including the failing one', () => {
    expect(lines('proc main():\n    i = 0  # 2\n    while i < 1:  # 3\n        i = i + 1  # 4')).toEqual([2, 3, 4, 3])
  })

  it('drops statements without a line', () => {
    expect(lines('proc main():\n    x = 1\n    y = 2  # 3')).toEqual([3])
  })
})

describe('prose-step builtins', () => {
  const v = (src: string) => runStepLang(`proc main():\n    r = ${src}  # 2`, { d: [5, 2, 9, 2], done: [false, true, false, false] }, 'main()').at(-1)?.vars.r

  it('argmin and argmax return a 1-based index, first wins ties, skip mask is honoured', () => {
    expect(v('argmin(d)')).toBe(2)
    expect(v('argmin(d, done)')).toBe(4)
    expect(v('argmax(d)')).toBe(3)
    expect(v('argmin(d, [true, true, true, true])')).toBe(0)
  })

  it('newlist builds independent rows', () => {
    const g = `proc main():\n    m = newlist(2, newlist(2, 0))  # 2\n    m[1][1] = 7  # 3`
    expect(runStepLang(g, {}, 'main()').at(-1)?.vars.m).toEqual([[7, 0], [0, 0]])
  })

  it('swap, append, enqueue/dequeue and copy work', () => {
    const src = `
proc main():
    a = [1, 2, 3]  # 2
    swap(a, 1, 3)  # 3
    append(a, 4)  # 4
    q = [9]  # 5
    enqueue(q, 8)  # 6
    h = dequeue(q)  # 7
    c = copy(a, 2, 3)  # 8
`
    expect(runStepLang(src, {}, 'main()').at(-1)?.vars).toEqual({ a: [3, 2, 1, 4], q: [8], h: 9, c: [2, 1] })
  })
})

describe('hostile programs', () => {
  const body = (s: string) => `proc main():\n${s.split('\n').map((l) => '    ' + l).join('\n')}`

  it('stops an infinite loop at the step limit', () => {
    expect(() => runStepLang(body('while true:  # 1\n    x = 1  # 2'), {}, 'main()')).toThrow('step limit')
  })

  it('stops a loop that records no step', () => {
    expect(() => runStepLang(body('while true:\n    x = 1'), {}, 'main()')).toThrow('step limit')
  })

  it('stops runaway and branching recursion', () => {
    expect(() => runStepLang('proc f(n):\n    return f(n + 1)  # 2\nproc main():\n    f(0)  # 4', {}, 'main()')).toThrow('recursion')
    const src = 'proc f(n):\n    return f(n + 1) + f(n + 1)\nproc main():\n    f(0)  # 4'
    expect(() => runStepLang(src, {}, 'main()')).toThrow(StepLangError)
  })

  it('refuses to allocate past the memory limit', () => {
    expect(() => runStepLang(body('a = newlist(100000000, 0)  # 1'), {}, 'main()')).toThrow('memory limit')
    expect(() => runStepLang(body('a = [0]  # 1\nwhile true:  # 2\n    append(a, a)  # 3'), {}, 'main()')).toThrow(StepLangError)
    expect(() => runStepLang(body('s = "ab"  # 1\nwhile true:  # 2\n    s = s + s  # 3'), {}, 'main()')).toThrow('memory limit')
  })

  it('refuses a trace that would grow past the memory limit', () => {
    const src = body('a = newlist(50000, 0)  # 1\nwhile true:  # 2\n    a[1] = a[1] + 1  # 3')
    expect(() => runStepLang(src, {}, 'main()', { maxSteps: 1e9 })).toThrow('memory limit')
  })

  it('has no way to reach files, the network or the host', () => {
    for (const call of ['require("fs")', 'import("fs")', 'fetch("http://x")', 'eval("1")', 'process', 'globalThis', 'window', 'open("a")', 'Function("return 1")']) {
      expect(() => runStepLang(body(`x = ${call}  # 1`), {}, 'main()'), call).toThrow(StepLangError)
    }
    expect(() => runStepLang('import os\nproc main():\n    x = 1  # 3', {}, 'main()')).toThrow(StepLangError)
  })

  it('does not resolve inherited object properties as names, builtins or procedures', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(() => runStepLang(body(`x = ${name}  # 1`), {}, 'main()'), name).toThrow('undefined variable')
      expect(() => runStepLang(body(`x = ${name}(1)  # 1`), {}, 'main()'), name).toThrow('unknown procedure')
    }
  })

  it('cannot pollute prototypes through assignment or an input with a __proto__ key', () => {
    runStepLang(body('__proto__ = [1]  # 1\nconstructor = 2  # 2'), {}, 'main()')
    const input = JSON.parse('{"__proto__": {"polluted": 1}, "a": [1]}') as Record<string, unknown>
    const f = runStepLang(body('x = a[1]  # 1'), input, 'main()')
    expect(f[0]?.vars.x).toBe(1)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('rejects arithmetic on non-numbers and indexing a non-list', () => {
    expect(() => runStepLang(body('x = [1] + [2]  # 1'), {}, 'main()')).toThrow(StepLangError)
    expect(() => runStepLang(body('x = "a"[1]  # 1'), {}, 'main()')).toThrow('non-list')
    expect(() => runStepLang(body('x = 1 < "a"  # 1'), {}, 'main()')).toThrow(StepLangError)
  })

  it('turns a parser stack overflow and oversized source into a StepLangError', () => {
    expect(() => runStepLang(body(`x = ${'('.repeat(50000)}1${')'.repeat(50000)}  # 1`), {}, 'main()')).toThrow(StepLangError)
    expect(() => runStepLang('x'.repeat(200000), {}, 'main()')).toThrow('too long')
  })

  it('rejects a bad entry call and an unknown procedure', () => {
    expect(() => runStepLang('proc main():\n    x = 1  # 2', {}, 'nope()')).toThrow('unknown procedure')
    expect(() => runStepLang('proc main():\n    x = 1  # 2', {}, 'main() main()')).toThrow(StepLangError)
  })
})
