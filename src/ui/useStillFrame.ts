import { useEffect, useState } from 'react'

/** Draws the loaded image on a canvas, which gives it as a PNG blob (or null). */
function drawToBlob(
  image: HTMLImageElement,
  done: (blob: Blob | null) => void
): void {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')?.drawImage(image, 0, 0)
  canvas.toBlob(done)
}

/**
 * The first frame of an animated image as a still URL; null while it is drawn
 * (the image is not shown meanwhile, so that it never plays) or when it
 * cannot be, then `src` itself. Without `isStill`, `src` as it is.
 */
export function useStillFrame(
  src: string | null,
  isStill: boolean
): string | null {
  const [frame, setFrame] = useState<{ src: string; url: string } | null>(null)
  useEffect(() => {
    if (!src || !isStill) return
    let isStale = false
    // `url` is `src` until a still blob is made: only that object URL is
    // revoked by the cleanup, never `src`.
    let url = src
    const image = new Image()
    image.onload = () => {
      drawToBlob(image, blob => {
        // A blob arriving after the cleanup is dropped: no URL is created.
        if (isStale) return
        if (blob) url = URL.createObjectURL(blob)
        setFrame({ src, url })
      })
    }
    image.onerror = () => {
      if (!isStale) setFrame({ src, url })
    }
    // Firefox taints the canvas for an image of another origin, even when the
    // media worker answers in cors mode; asking for CORS keeps it clean.
    image.crossOrigin = 'anonymous'
    image.src = src
    return () => {
      isStale = true
      if (url !== src) URL.revokeObjectURL(url)
    }
  }, [src, isStill])
  if (!isStill) return src
  return frame?.src === src ? frame.url : null
}
