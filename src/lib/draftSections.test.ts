import { describe, expect, it } from 'vitest'
import { anchorText, blocksOf, cutBlock, cutSection, isCut, restoreSection, editSection, sectionBody, joinDraft, propertyOf, rejectSection, splitDraft } from './draftSections'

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

describe('editing a section', () => {
  const text = '---\nslides: L\n---\n<!--s1-->\n<!--src:ai-->\n## One\n\nOld.\n\n<!--s2-->\nTwo.\n'

  it('offers the words without the markers above them', () => {
    expect(sectionBody(text, 0)).toBe('## One\n\nOld.')
  })

  it('replaces only those words', () => {
    expect(editSection(text, 0, '## One\n\nNew.\n')).toBe(text.replace('Old.', 'New.'))
  })

  it('edits one of two sections citing the same slide', () => {
    expect(editSection('<!--s1-->\nA\n\n<!--s1-->\nB\n', 1, 'C')).toBe('<!--s1-->\nA\n\n<!--s1-->\nC\n')
  })

  it('keeps CRLF line endings', () => {
    const crlf = text.replace(/\n/g, '\r\n')
    expect(editSection(crlf, 0, '## One\n\nNew.')).toBe(crlf.replace('Old.', 'New.'))
  })
})

describe('cutting', () => {
  const text = '<!--s1-->\n<!--src:ai-->\n## One\n\n- a\n- b\n\n```\nx\n\ny\n```\n\n<!--s2-->\nTwo.\n'

  it('splits a section into headings, list items and whole fences', () => {
    expect(blocksOf(sectionBody(text, 0)).map((b) => b.text)).toEqual(['## One', '- a', '- b', '```\nx\n\ny\n```'])
  })

  it('removes one block and nothing else', () => {
    const cut = cutBlock(text, 0, 1)
    expect(cut).toBe(text.replace('- a\n', ''))
    expect(isCut(splitDraft(cut).sections[0]?.text ?? '')).toBe(false)
  })

  it('leaves only the anchors and the marker of a section that is not needed', () => {
    const cut = cutSection(text, 0)
    expect(cut).toBe('<!--s1-->\n<!--cut-->\n\n<!--s2-->\nTwo.\n')
    expect(isCut(splitDraft(cut).sections[0]?.text ?? '')).toBe(true)
    expect(splitDraft(cut).sections).toHaveLength(2)
  })

  it('counts a section as cut once its last block goes', () => {
    expect(cutBlock('<!--s1-->\nOnly.\n', 0, 0)).toBe('<!--s1-->\n<!--cut-->\n')
  })

  it('keeps the next section apart when a cut section gets new words', () => {
    expect(editSection(cutSection(text, 0), 0, 'New')).toBe('<!--s1-->\nNew\n\n<!--s2-->\nTwo.\n')
  })

  it('keeps display maths whole', () => {
    expect(blocksOf('$$\na\n\n+ b\n$$').map((b) => b.text)).toEqual(['$$\na\n\n+ b\n$$'])
  })

  it('takes a provenance line away with the block under it', () => {
    const marked = '<!--s1-->\n<!--src:ai-->\nA\n\n<!--src:ai-->\nB\n\nC\n'
    expect(cutBlock(marked, 0, 1)).toBe('<!--s1-->\n<!--src:ai-->\nA\n\nC\n')
    expect(cutBlock(marked, 0, 0)).toBe('<!--s1-->\n<!--src:ai-->\nB\n\nC\n')
  })

  it('keeps the callouts about the whole lecture and the definitions', () => {
    const last = '<!--s1-->\nWords[^1].\n\n[^1]: Source\n\n<!--src:ai-->\n> [!question] Unclear in the slides\n> - x\n'
    const cut = cutSection(last, 0)
    expect(cut).not.toContain('Words')
    expect(cut).toContain('<!--src:ai-->\n> [!question] Unclear in the slides\n> - x')
    expect(cut).toContain('[^1]: Source')
  })

  it('puts a section back as it was', () => {
    const before = splitDraft(text).sections[0]?.text ?? ''
    expect(restoreSection(cutSection(text, 0), 0, before)).toBe(text)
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
