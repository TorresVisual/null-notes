import { describe, it, expect } from 'vitest'
import { approveDiagram, findDiagramDrafts, withDiagramSource } from './diagramDrafts'

const block = (source: string, image = 'Notes.assets/fig%201.png') =>
  `<!--src:ai-->\n\`\`\`mermaid\n${source}\n\`\`\`\n\n> [!warning] Draft diagram\n> Redrawn by AI from ![](${image}). Check it against the image.\n`

const NOTE = `# Graphs\n\nIntro.\n\n${block('flowchart TD\n  A --> B')}\nAfter.\n`

describe('diagramDrafts', () => {
  it('finds a draft with its source and original image', () => {
    const [draft] = findDiagramDrafts(NOTE)
    expect(draft?.source).toBe('flowchart TD\n  A --> B')
    expect(draft?.image).toBe('Notes.assets/fig%201.png')
    expect(findDiagramDrafts('```mermaid\nflowchart TD\n```\n')).toEqual([])
  })

  it('approving leaves a plain mermaid block and the rest of the note', () => {
    const [draft] = findDiagramDrafts(NOTE)
    expect(approveDiagram(NOTE, draft!)).toBe('# Graphs\n\nIntro.\n\n```mermaid\nflowchart TD\n  A --> B\n```\n\nAfter.\n')
  })

  it('an edited source stays a draft until approved', () => {
    const [draft] = findDiagramDrafts(NOTE)
    const edited = withDiagramSource(NOTE, draft!, 'flowchart TD\n  A --> C')
    expect(findDiagramDrafts(edited)[0]?.source).toBe('flowchart TD\n  A --> C')
    expect(edited).toContain('<!--src:ai-->')
  })
})
