import type { ConceptMastery, MasteryState } from '../types'

export type Skill = 'locked' | 'in-progress' | 'mastered'

export interface ConceptNode {
  id: string
  skill: Skill
  state: MasteryState
}

export interface ConceptEdge {
  source: string
  target: string
  kind: 'requires'
}

const READY: MasteryState[] = ['Developing', 'Strong', 'Mastered']

// A prerequisite is met at Developing, the same bar that unlocks a lecture's boss fight.
// Only an unstarted concept is locked: evidence already earned is never hidden behind a lock.
export function conceptMap(concepts: ConceptMastery[]): { nodes: ConceptNode[]; edges: ConceptEdge[] } {
  const byName = new Map(concepts.map((c) => [c.name, c]))
  const prerequisites = (c: ConceptMastery) => c.requires.flatMap((r) => byName.get(r) ?? [])
  const nodes = concepts.map((c): ConceptNode => {
    const locked = c.state === 'Unfamiliar' && prerequisites(c).some((p) => !READY.includes(p.state))
    const skill: Skill = c.state === 'Mastered' ? 'mastered' : locked ? 'locked' : 'in-progress'
    return { id: c.name, skill, state: c.state }
  })
  const edges = concepts.flatMap((c) =>
    prerequisites(c).map((p): ConceptEdge => ({ source: p.name, target: c.name, kind: 'requires' })),
  )
  return { nodes, edges }
}
