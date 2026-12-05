import { useState } from 'react'
import { FileSearch } from 'lucide-react'
import { DiagramReview } from './DiagramReview'

interface DiagramDraftBarProps {
  path: string
}

export function DiagramDraftBar({ path }: DiagramDraftBarProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="conflict-bar is-warning" role="status">
      <FileSearch size={14} />
      <span>This note has an AI-drawn diagram. Check it against the original.</span>
      <button className="is-primary" onClick={() => setOpen(true)}>
        Review diagram
      </button>
      {open && <DiagramReview path={path} onClose={() => setOpen(false)} />}
    </div>
  )
}
