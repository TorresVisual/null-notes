import { describe, it, expect } from 'vitest'
import { nextStep } from './lectureStep'

const status = { path: '/l.md', notes: 'approved' as const, concepts: 3, conceptDrafts: 0, items: 5, itemDrafts: 0 }

describe('nextStep', () => {
  it('asks to process a lecture without notes', () => {
    expect(nextStep({ ...status, notes: 'none', concepts: 0, items: 0 })).toBe('process')
  })

  it('puts the notes draft before anything made from it', () => {
    expect(nextStep({ ...status, notes: 'draft', conceptDrafts: 2 })).toBe('reviewNotes')
  })

  it('asks for waiting concept drafts, then item drafts', () => {
    expect(nextStep({ ...status, conceptDrafts: 2, itemDrafts: 1 })).toBe('reviewConcepts')
    expect(nextStep({ ...status, itemDrafts: 1 })).toBe('reviewItems')
  })

  it('processes approved notes that have no concepts yet', () => {
    expect(nextStep({ ...status, concepts: 0 })).toBe('process')
  })

  it('leaves a finished or hand-written lecture alone', () => {
    expect(nextStep(status)).toBeNull()
    expect(nextStep({ ...status, notes: 'own', concepts: 0 })).toBeNull()
  })
})
