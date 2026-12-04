import { describe, expect, it } from 'vitest'
import { anchorText, joinDraft, propertyOf, rejectSection, splitDraft } from './draftSections'

const DRAFT =
  '---\nstatus: draft\nslides: L3\n---\n\n# Halting\n\n' +
  '<!--s1-->\n<!--src:ai-->\nIntro.\n\n' +
  '<!--s2-->\n<!--s3-->\n<!--src:ai-->\nHalting problem.\n\n' +
  '<!--s4-->\n<!--src:ai-->\nDiagonal.\n'

describe('splitDraft', () => {
  it('splits on slide anchors and joins back to the same text', () => {
    const { head, sections } = splitDraft(DRAFT)
    expect(head).toBe('---\nstatus: draft\nslides: L3\n---\n\n# Halting\n\n')
    expect(sections.map((s) => s.ids)).toEqual([['s1'], ['s2', 's3'], ['s4']])
    expect(joinDraft(head, sections)).toBe(DRAFT)
  })

  it('has no sections in a note without anchors', () => {
    expect(splitDraft('# Plain\n').sections).toEqual([])
  })
})

describe('rejectSection', () => {
  const previous = DRAFT.replace('Halting problem.', 'Older text.')

  it('puts the previous version of the section back', () => {
    const out = rejectSection(DRAFT, previous, 's2')
    expect(out).toContain('Older text.')
    expect(out).not.toContain('Halting problem.')
    expect(out).toContain('Intro.')
    expect(out).toContain('Diagonal.')
  })

  it('removes a section the previous version did not have', () => {
    const out = rejectSection(DRAFT, '# Halting\n', 's4')
    expect(out).not.toContain('Diagonal.')
    expect(out).toContain('Intro.')
  })

  it('removes the section when there is no previous version', () => {
    expect(rejectSection(DRAFT, null, 's1')).not.toContain('Intro.')
  })

  it('leaves the text alone for an unknown section', () => {
    expect(rejectSection(DRAFT, null, 's9')).toBe(DRAFT)
  })
})

describe('anchorText', () => {
  const slides = '<!--s1-->\nIntro\n\n<!--s2-->\n\n<!--s3-->\nHalting\n'

  it('returns the text between a slide anchor and the next', () => {
    expect(anchorText(slides, 's3')).toBe('Halting')
    expect(anchorText(slides, 's1')).toBe('Intro')
  })

  it('is empty for a blank or unknown slide', () => {
    expect(anchorText(slides, 's2')).toBe('')
    expect(anchorText(slides, 's8')).toBe('')
  })
})

describe('propertyOf', () => {
  it('reads a frontmatter value', () => {
    expect(propertyOf(DRAFT, 'slides')).toBe('L3')
    expect(propertyOf(DRAFT, 'status')).toBe('draft')
    expect(propertyOf('# x\n', 'status')).toBeNull()
  })
})
