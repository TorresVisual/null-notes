import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { useLightboxStore } from '../store/lightbox'
import { useImageZoom } from '../hooks/useImageZoom'

interface ImageLightboxProps {
  src: string
  alt: string
  onClose: () => void
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const { zoomed, onKeyDown, stageProps, imageProps } = useImageZoom(onClose)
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
        onKeyDown={onKeyDown}
        // The frame around the image counts as outside it.
        onClick={(event) => event.target === event.currentTarget && onClose()}
        onCloseAutoFocus={() => {
          if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
        }}
      >
        <DialogTitle className="sr-only">{alt || 'Image'}</DialogTitle>
        <button type="button" className="image-lightbox-stage" aria-label="Zoom" aria-pressed={zoomed} {...stageProps}>
          <img src={src} alt={alt} {...imageProps} />
        </button>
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
