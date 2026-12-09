import { describe, expect, it } from 'vitest'
import { hideSlideNotes, type TreeEntry } from './folderTree'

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
