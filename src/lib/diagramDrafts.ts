export interface DiagramDraft {
  start: number
  end: number
  source: string
  image: string
}

// The block `ai::diagram::block` writes: provenance marker, mermaid fence, then
// the warning callout naming the original image.
const DRAFT_BLOCK = /<!--src:ai-->\n```mermaid\n([\s\S]*?)\n```\n\n> \[!warning\] Draft diagram\n> Redrawn by AI from !\[\]\((.*?)\)\. Check it against the image\.\n?/g

export function findDiagramDrafts(text: string): DiagramDraft[] {
  return [...text.matchAll(DRAFT_BLOCK)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    source: m[1] ?? '',
    image: m[2] ?? '',
  }))
}

const fence = (source: string) => `\`\`\`mermaid\n${source.trim()}\n\`\`\`\n`

export function approveDiagram(text: string, draft: DiagramDraft): string {
  return text.slice(0, draft.start) + fence(draft.source) + text.slice(draft.end)
}

export function withDiagramSource(text: string, draft: DiagramDraft, source: string): string {
  const old = text.slice(draft.start, draft.end)
  return text.slice(0, draft.start) + old.replace(draft.source, () => source.trim()) + text.slice(draft.end)
}
