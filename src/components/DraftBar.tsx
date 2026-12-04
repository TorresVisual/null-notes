import { useState } from 'react'
import { FileSearch } from 'lucide-react'
import { DraftReview } from './DraftReview'

interface DraftBarProps {
  path: string
}

export function DraftBar({ path }: DraftBarProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="conflict-bar is-warning" role="status">
      <FileSearch size={14} />
      <span>This note is an AI draft. Review it before relying on it.</span>
      <button className="is-primary" onClick={() => setOpen(true)}>
        Review draft
      </button>
      {open && <DraftReview path={path} onClose={() => setOpen(false)} />}
    </div>
  )
}
