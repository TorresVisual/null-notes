import type { NoteMetadata } from '../types'
import { folderName } from './pathPrefix'

export interface FolderTreeNode {
  type: 'folder'
  name: string
  path: string
  children: TreeEntry[]
}

export interface NoteTreeNode {
  type: 'note'
  name: string
  path: string
  note: NoteMetadata
}

export interface CanvasTreeNode {
  type: 'canvas'
  name: string
  path: string
}

export type TreeEntry = FolderTreeNode | NoteTreeNode | CanvasTreeNode

interface MutableFolder {
  name: string
  path: string
  folders: Map<string, MutableFolder>
  notes: NoteMetadata[]
  canvases: string[]
}

export const noteFileName = (path: string) => folderName(path).replace(/\.md$/i, '')

export const lectureNotesPath = (lecturePath: string) => lecturePath.replace(/\.md$/i, ' Notes.md')

// The sidebar label of a lecture's Notes: the slides' title without the lecture
// number (the order already says it) or a "CS50"-style course prefix.
export function lectureTopic(slidesName: string): string {
  const topic = slidesName
    .replace(/^\s*\d+[a-z]?\s*-\s*/i, '')
    .replace(/^[A-Z]{2,}-?\d+\s*(-\s*)?/, '')
    .trim()
  return topic || slidesName
}

// A lecture's slides are source material for its generated notes; once the notes
// exist the slides row only clutters the list (they stay reachable from the overview).
export function hideSlideNotes(entries: TreeEntry[], lecturePaths: string[]): TreeEntry[] {
  const notePaths = new Set(entries.map((e) => e.path))
  const slides = new Set(lecturePaths.filter((p) => notePaths.has(lectureNotesPath(p))))
  return entries
    .filter((e) => !slides.has(e.path))
    .map((e) => (e.type === 'folder' ? { ...e, children: hideSlideNotes(e.children, lecturePaths) } : e))
}

const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

function relativeSegments(root: string, path: string): string[] {
  const normalizedRoot = root.replace(/[\\/]+$/, '')
  const rest = path.slice(normalizedRoot.length).replace(/^[\\/]+/, '')
  return rest.split(/[\\/]+/).filter(Boolean)
}

function ensureFolder(root: MutableFolder, segments: string[], separator: string): MutableFolder {
  let current = root
  let currentPath = root.path
  for (const segment of segments) {
    currentPath = `${currentPath}${separator}${segment}`
    let next = current.folders.get(segment)
    if (!next) {
      next = { name: segment, path: currentPath, folders: new Map(), notes: [], canvases: [] }
      current.folders.set(segment, next)
    }
    current = next
  }
  return current
}

// Lectures (and their Notes) go first, in lecture order; everything else by name.
function byLectureThenName(numbers: ReadonlyMap<string, number>) {
  return (a: NoteTreeNode, b: NoteTreeNode) => {
    const na = numbers.get(a.path)
    const nb = numbers.get(b.path)
    if (na !== undefined && nb !== undefined) return na - nb || naturalCompare(a.name, b.name)
    if (na !== undefined) return -1
    if (nb !== undefined) return 1
    return naturalCompare(a.name, b.name)
  }
}

function toTreeEntries(folder: MutableFolder, numbers: ReadonlyMap<string, number>): TreeEntry[] {
  const folderEntries: FolderTreeNode[] = [...folder.folders.values()]
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((f) => ({ type: 'folder', name: f.name, path: f.path, children: toTreeEntries(f, numbers) }))

  const noteEntries: NoteTreeNode[] = [...folder.notes]
    .map((n) => ({ type: 'note' as const, name: noteFileName(n.path), path: n.path, note: n }))
    .sort(byLectureThenName(numbers))

  const canvasEntries: CanvasTreeNode[] = folder.canvases
    .map((path) => ({ type: 'canvas' as const, name: folderName(path).replace(/\.(canvas|base)$/, ''), path }))
    .sort((a, b) => naturalCompare(a.name, b.name))

  return [...folderEntries, ...noteEntries, ...canvasEntries]
}

export function buildFolderTree(
  root: string,
  folders: string[],
  notes: NoteMetadata[],
  canvases: string[] = [],
  lectureNumbers: ReadonlyMap<string, number> = new Map(),
): TreeEntry[] {
  // Reconstructed folder paths must use the same separator as the root
  // (backslash on Windows) so they round-trip byte-for-byte through
  // backend commands like create_note — a note created "in" a folder
  // whose path mixes '/' into a Windows root gets a path string a later
  // filesystem scan won't recognize as the same file.
  const separator = root.includes('\\') ? '\\' : '/'
  const rootFolder: MutableFolder = { name: '', path: root, folders: new Map(), notes: [], canvases: [] }

  for (const folderPath of folders) {
    const segments = relativeSegments(root, folderPath)
    if (segments.length > 0) {
      ensureFolder(rootFolder, segments, separator)
    }
  }

  for (const noteItem of notes) {
    const segments = relativeSegments(root, noteItem.path)
    const noteName = segments.pop()
    if (noteName === undefined) continue
    const parent = ensureFolder(rootFolder, segments, separator)
    parent.notes.push(noteItem)
  }

  for (const canvasPath of canvases) {
    const segments = relativeSegments(root, canvasPath)
    segments.pop()
    ensureFolder(rootFolder, segments, separator).canvases.push(canvasPath)
  }

  return toTreeEntries(rootFolder, lectureNumbers)
}
