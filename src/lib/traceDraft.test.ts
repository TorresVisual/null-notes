import { describe, expect, it } from 'vitest'
import { traceFromDraft } from './traceDraft'
import { parseChecks, checkTrace } from './traceInvariants'
import { parseFrames } from './tracePlayer'

const pseudocode = 'bubble(A)\n  for i = 1 to n-1\n    tausche A[i], A[i+1]'

const program = `
proc bubble(A):
    for i = 1 to len(A) - 1:  # 2
        if A[i] > A[i + 1]:  # 3
            swap(A, i, i + 1)  # 3
`
const good = {
  program,
  entry: 'bubble(A)',
  input: { A: [3, 2, 1] },
  checks: [{ kind: 'permutation', var: 'A' }],
}

describe('traceFromDraft', () => {
  it('turns a passing draft into trace text that checks out again', () => {
    const r = traceFromDraft(good, pseudocode)
    if (!r.ok) throw new Error(r.problems.join('; '))
    const frames = parseFrames(r.trace)
    expect(frames.length).toBeGreaterThan(0)
    expect(checkTrace(frames, {}, 3, parseChecks(r.trace))).toEqual([])
  })

  it('does not offer a trace that fails an invariant', () => {
    const r = traceFromDraft({ ...good, checks: [{ kind: 'sorted', var: 'A' }] }, pseudocode)
    expect(r).toEqual({ ok: false, problems: ['A is not sorted at the end'] })
    const wrong = traceFromDraft({ ...good, checks: [{ kind: 'reference', var: 'A', expected: [1, 2, 3] }] }, pseudocode)
    expect(wrong.ok).toBe(false)
  })

  it('does not offer a trace pointing at lines the pseudocode lacks', () => {
    const r = traceFromDraft({ ...good, program: program.replace('# 3', '# 9') }, pseudocode)
    expect(r.ok).toBe(false)
  })

  it('reports an interpreter error and never runs host code', () => {
    const r = traceFromDraft({ ...good, program: 'proc bubble(A):\n    x = y  # 1' }, pseudocode)
    expect(r).toEqual({ ok: false, problems: ['the program failed: undefined variable y'] })
    const host = traceFromDraft({ ...good, program: 'proc bubble(A):\n    x = constructor  # 1' }, pseudocode)
    expect(host.ok).toBe(false)
  })

  it('rejects a malformed or empty draft', () => {
    for (const bad of [null, {}, { ...good, input: [1] }, { ...good, checks: 'x' }]) {
      expect(traceFromDraft(bad, pseudocode)).toEqual({ ok: false, problems: ['the draft is malformed'] })
    }
    expect(traceFromDraft({ ...good, program: 'proc bubble(A):\n    x = 1' }, pseudocode)).toEqual({
      ok: false,
      problems: ['the program recorded no steps'],
    })
  })
})
