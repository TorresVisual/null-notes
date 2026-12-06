import { describe, it, expect } from 'vitest'
import { conceptMap } from './conceptMap'
import type { ConceptMastery, MasteryState } from '../types'

function c(name: string, state: MasteryState, requires: string[] = []): ConceptMastery {
  return { name, state, points: 0, successDays: 0, reasons: [], evidence: [], repeated: [], requires }
}

describe('conceptMap', () => {
  it('locks an unstarted concept until its prerequisites reach Developing', () => {
    const { nodes } = conceptMap([c('A', 'Learning'), c('B', 'Unfamiliar', ['A']), c('C', 'Unfamiliar', ['B'])])
    expect(nodes.map((n) => [n.id, n.skill])).toEqual([
      ['A', 'in-progress'],
      ['B', 'locked'],
      ['C', 'locked'],
    ])
  })

  it('unlocks once every prerequisite is Developing or better, and shows Mastered', () => {
    const { nodes } = conceptMap([c('A', 'Mastered'), c('B', 'Developing'), c('C', 'Unfamiliar', ['A', 'B'])])
    expect(nodes.map((n) => n.skill)).toEqual(['mastered', 'in-progress', 'in-progress'])
  })

  it('draws an edge from prerequisite to concept and ignores unknown names', () => {
    const { edges } = conceptMap([c('A', 'Learning'), c('B', 'Learning', ['A', 'Missing'])])
    expect(edges).toEqual([{ source: 'A', target: 'B', kind: 'requires' }])
  })
})
