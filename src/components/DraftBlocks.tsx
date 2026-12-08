import { Scissors } from 'lucide-react'
import { blocksOf } from '../lib/draftSections'
import { EmbedBody } from '../editor/extensions/NoteEmbedView'

interface DraftBlocksProps {
  body: string
  /** The provenance line above the first block. */
  marker: string
  path: string
  onCut: (block: number) => void
}

// A draft section's text, each block with its own cut button. The button sits
// beside the rendered block, which keeps its clicks to itself.
export function DraftBlocks({ body, marker, path, onCut }: DraftBlocksProps) {
  return (
    <>
      {blocksOf(body).map((block, i) => (
        <div className="draft-block" key={`${i} ${block.text}`}>
          <EmbedBody markdown={i === 0 && marker ? `${marker}\n${block.text}` : block.text} path={path} />
          <button className="trash-action draft-cut" aria-label={`Cut: ${block.text.slice(0, 60)}`} title="Not needed: cut this" onClick={() => onCut(i)}>
            <Scissors size={12} />
          </button>
        </div>
      ))}
    </>
  )
}
