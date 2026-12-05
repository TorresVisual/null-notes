import { describe, expect, it } from 'vitest'
import { parseKeys, parseTreeSpec, treeSource } from './treeTraces'
import type { TreeOp } from './treeTraces'
import { splitAlgorithm } from '../editor/extensions/AlgorithmBlock'
import { parseFrames, parseLineMap } from './tracePlayer'
import { checkTrace, parseChecks } from './traceInvariants'

const KEYS = '50 30 70 20 40 60 80'

function run(op: TreeOp, arg = '', keys = KEYS) {
  const { code, trace } = splitAlgorithm(treeSource({ op, keys, arg }))
  const frames = parseFrames(trace)
  const problems = checkTrace(frames, parseLineMap(trace), code.split('\n').length, parseChecks(trace))
  return { code, trace, frames, problems, last: frames[frames.length - 1]?.vars }
}

describe('operations keep the tree valid at every step', () => {
  it.each<[TreeOp, string]>([
    ['insert', '65'],
    ['insert', '50'],
    ['insert', '10'],
    ['search', '40'],
    ['search', '45'],
    ['delete', '20'],
    ['delete', '30'],
    ['delete', '50'],
    ['delete', '99'],
    ['inorder', ''],
    ['preorder', ''],
    ['postorder', ''],
  ])('%s %s', (op, arg) => {
    expect(run(op, arg).problems).toEqual([])
  })

  it('works from and down to an empty tree', () => {
    expect(run('insert', '5', '').last?.keys).toEqual([5])
    expect(run('delete', '5', '5').last?.keys).toEqual([])
    expect(run('inorder', '', '').problems).toEqual([])
  })
})

describe('results', () => {
  it('insert adds the key once, delete removes it', () => {
    expect(run('insert', '65').last?.keys).toEqual([20, 30, 40, 50, 60, 65, 70, 80])
    expect(run('insert', '50').last?.keys).toEqual([20, 30, 40, 50, 60, 70, 80])
    expect(run('delete', '50').last?.keys).toEqual([20, 30, 40, 60, 70, 80])
    expect(run('delete', '99').last?.keys).toEqual([20, 30, 40, 50, 60, 70, 80])
  })

  it('delete of a node with two children keeps a valid shape', () => {
    expect(run('delete', '50').last?.tree).toEqual([60, [30, [20, null, null], [40, null, null]], [70, null, [80, null, null]]])
  })

  it('search walks the path and ends on found or miss', () => {
    expect(run('search', '40').frames.map((f) => f.vars.cur)).toEqual([null, 50, 30, 40, 40, null])
    expect(run('search', '45').frames.map((f) => f.at)).toEqual(['start', 'cmp', 'cmp', 'cmp', 'miss', 'done'])
  })

  it('traversals visit in order', () => {
    expect(run('inorder').last?.out).toEqual([20, 30, 40, 50, 60, 70, 80])
    expect(run('preorder').last?.out).toEqual([50, 30, 20, 40, 70, 60, 80])
    expect(run('postorder').last?.out).toEqual([20, 40, 30, 60, 80, 70, 50])
  })
})

describe('tree text', () => {
  it('rejects non-integers, a missing key and an unknown op', () => {
    expect(() => parseKeys('1 x')).toThrow()
    expect(() => treeSource({ op: 'insert', keys: KEYS, arg: '' })).toThrow()
    expect(() => treeSource({ op: 'insert', keys: KEYS, arg: '1 2' })).toThrow()
    expect(() => treeSource({ op: 'nope' as TreeOp, keys: KEYS, arg: '' })).toThrow()
  })

  it('round-trips its spec through the trace', () => {
    expect(parseTreeSpec(run('insert', '65').trace)).toEqual({ op: 'insert', keys: KEYS, arg: '65' })
  })

  it('the check catches a broken tree', () => {
    const { frames, trace, code } = run('insert', '65')
    const broken = frames.map((f) => ({ ...f, vars: { ...f.vars, tree: [5, [9, null, null], null] } }))
    expect(checkTrace(broken, parseLineMap(trace), code.split('\n').length, parseChecks(trace))).not.toEqual([])
  })
})
