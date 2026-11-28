import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { useLightboxStore } from '../store/lightbox'

interface ImageLightboxProps {
  src: string
  alt: string
  onClose: () => void
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const [actualSize, setActualSize] = useState(false)
  // Read on the first render, before the dialog takes focus. Radix only returns
  // focus to a DialogTrigger, and there is none here.
  const [opener] = useState(() => document.activeElement)

  useEffect(() => {
    useLightboxStore.setState({ close: onClose })
    return () => useLightboxStore.setState({ close: null })
  }, [onClose])

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="image-lightbox"
        showCloseButton={false}
        aria-describedby={undefined}
        // The frame around the image counts as outside it.
        onClick={(event) => event.target === event.currentTarget && onClose()}
        onCloseAutoFocus={() => {
          if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
        }}
      >
        <DialogTitle className="sr-only">{alt || 'Image'}</DialogTitle>
        <div className="image-lightbox-scroll">
          <button
            type="button"
            className="image-lightbox-toggle"
            aria-label="Actual size"
            aria-pressed={actualSize}
            onClick={() => setActualSize((on) => !on)}
          >
            <img src={src} alt={alt} />
          </button>
        </div>
        <button
          type="button"
          className="settings-panel-close image-lightbox-close"
          onClick={onClose}
          aria-label="Close"
          title="Close"
        >
          <X size={16} />
        </button>
      </DialogContent>
    </Dialog>
  )
}
