import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../lib/tauri'

interface SlidePageProps {
  workspace: string
  slidesPath: string
  slide: string
  fallback: ReactNode
}

// One page of the lecture's stored PDF. A lecture without one (written by hand,
// or its PDF deleted) shows `fallback`. Key it by slide.
export function SlidePage({ workspace, slidesPath, slide, fallback }: SlidePageProps) {
  const [image, setImage] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    api.pdf.readSlide(workspace, slidesPath, Number(slide.slice(1))).then(
      (data) => live && setImage(data),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [workspace, slidesPath, slide])

  if (failed) return <>{fallback}</>
  if (!image) return <p className="template-empty-hint">Loading slide…</p>
  return <img className="draft-slide" src={`data:image/png;base64,${image}`} alt={`Slide ${slide}`} />
}
