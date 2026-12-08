import { describe, expect, it } from 'vitest'
import type { NoteMetadata } from '../types'
import { resolveWikiLink, wikiLinkTargetFor } from './wikiLinkResolve'

const note = (path: string, title: string): NoteMetadata => ({
  id: path,
  title,
  path,
  workspace: '/ws',
  updatedAt: 0,
})

const a = note('/ws/A/Sheet 01.md', 'Sheet 01')
const b = note('/ws/B/Sheet 01.md', 'Sheet 01')
const summary = note('/ws/B/Deep/Summary.md', 'Summary')
const notes = [b, a, summary]

describe('resolveWikiLink', () => {
  it('resolves a bare duplicate title the same way regardless of note order', () => {
    expect(resolveWikiLink('sheet 01', notes)).toBe(a)
    expect(resolveWikiLink('sheet 01', [a, b])).toBe(a)
  })

  it('resolves a qualified target to its own folder', () => {
    expect(resolveWikiLink('B/Sheet 01', notes)).toBe(b)
    expect(resolveWikiLink('Deep/Summary', notes)).toBe(summary)
  })

  it('falls back to the file name when no title matches', () => {
    const slides = note('/ws/lac-02-slides.md', 'lac_02_slides')
    const titled = note('/ws/Deep/x.md', 'lac-02-slides')
    expect(resolveWikiLink('lac-02-slides', [slides])).toBe(slides)
    expect(resolveWikiLink('lac-02-slides', [slides, titled])).toBe(titled)
  })

  it('requires the suffix to align on a path segment', () => {
    expect(resolveWikiLink('ep/Summary', notes)).toBeUndefined()
  })
})

describe('wikiLinkTargetFor', () => {
  it('keeps the bare title when it is unique', () => {
    expect(wikiLinkTargetFor(summary, notes)).toBe('Summary')
  })

  it('qualifies a duplicate title with the shortest unique path', () => {
    expect(wikiLinkTargetFor(b, notes)).toBe('B/Sheet 01')
    expect(resolveWikiLink(wikiLinkTargetFor(b, notes), notes)).toBe(b)
  })
})
