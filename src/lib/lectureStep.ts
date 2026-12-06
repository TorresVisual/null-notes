import type { LectureStatus } from '../types'

export type NextStep = 'process' | 'reviewNotes' | 'reviewConcepts' | 'reviewItems'

/** The one thing a lecture is waiting for, or null when nothing is. */
export function nextStep({ notes, concepts, conceptDrafts, itemDrafts }: LectureStatus): NextStep | null {
  if (notes === 'none') return 'process'
  if (notes === 'draft') return 'reviewNotes'
  if (conceptDrafts > 0) return 'reviewConcepts'
  if (itemDrafts > 0) return 'reviewItems'
  return notes === 'approved' && concepts === 0 ? 'process' : null
}
