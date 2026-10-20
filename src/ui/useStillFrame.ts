import { useEffect, useState } from 'react'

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
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.getContext('2d')?.drawImage(image, 0, 0)
      canvas.toBlob(blob => {
        if (!isStale)
          setFrame({ src, url: blob ? URL.createObjectURL(blob) : src })
      })
    }
    image.onerror = () => {
      if (!isStale) setFrame({ src, url: src })
    }
    image.src = src
    return () => {
      isStale = true
    }
  }, [src, isStill])
  if (!isStill) return src
  return frame?.src === src ? frame.url : null
}
