import { useEffect, useState } from 'react'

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

export function useStillFrame(
  src: string | null,
  isStill: boolean
): string | null {
  const [frame, setFrame] = useState<{ src: string; url: string } | null>(null)
  useEffect(() => {
    if (!src || !isStill) return
    let isStale = false
    let url = src
    const image = new Image()
    image.onload = () => {
      drawToBlob(image, blob => {
        if (isStale) return
        if (blob) url = URL.createObjectURL(blob)
        setFrame({ src, url })
      })
    }
    image.onerror = () => {
      if (!isStale) setFrame({ src, url })
    }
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
