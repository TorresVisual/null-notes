import { describe, expect, it } from 'vitest'
import { buildFolderTree, hideSlideNotes, lectureTopic, type TreeEntry } from './folderTree'

describe('lecture order', () => {
  it('sorts lectures by number, ahead of other notes, whatever their file names', () => {
    const meta = (path: string) => ({ path }) as never
    const tree = buildFolderTree(
      'C:/w',
      [],
      ['C:/w/Glossary.md', 'C:/w/Zebra.md', 'C:/w/Alpha.md', 'C:/w/Zebra Notes.md'].map(meta),
      [],
      new Map([
        ['C:/w/Zebra.md', 1],
        ['C:/w/Zebra Notes.md', 1],
        ['C:/w/Alpha.md', 2],
      ]),
    )
    expect(tree.map((e) => e.path)).toEqual(['C:/w/Zebra.md', 'C:/w/Zebra Notes.md', 'C:/w/Alpha.md', 'C:/w/Glossary.md'])
  })
})

describe('lectureTopic', () => {
  it('drops the lecture number and an acronym-number course prefix', () => {
    expect(lectureTopic('1a - AI-1 Introduction')).toBe('Introduction')
    expect(lectureTopic('2 - AI-1 - Rules')).toBe('Rules')
    expect(lectureTopic('3 - Object-oriented KR')).toBe('Object-oriented KR')
    expect(lectureTopic('SQL Joins')).toBe('SQL Joins')
  })
})

const note = (path: string): TreeEntry => ({ type: 'note', name: path, path, note: {} as never })

describe('hideSlideNotes', () => {
  it('hides a lecture only when its Notes exist, at any depth', () => {
    const tree: TreeEntry[] = [
      { type: 'folder', name: 'AI', path: 'AI', children: [note('AI/1.md'), note('AI/1 Notes.md'), note('AI/2.md')] },
    ]
    const out = hideSlideNotes(tree, ['AI/1.md', 'AI/2.md'])
    const folder = out[0]
    const children = folder?.type === 'folder' ? folder.children.map((c) => c.path) : []
    expect(children).toEqual(['AI/1 Notes.md', 'AI/2.md'])
  })
})
