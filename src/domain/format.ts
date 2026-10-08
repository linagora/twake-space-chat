import { type Attachment } from './attachment'

/** « 1:05 » for 65 000 ms; hours only past one. */
export function formatDuration(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds / 1000))
  const seconds = String(total % 60).padStart(2, '0')
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`
}

/**
 * The size an image takes in the timeline: its own, shrunk to fit the box,
 * never enlarged. A square box when the sender gave no dimensions. A very
 * thin image keeps a quarter of the box on its short side, cropped to fill
 * it, rather than a sliver of a few pixels.
 */
export function fitPreview(
  dimensions: Attachment['dimensions'],
  maxSide: number
): { width: number; height: number } {
  if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) {
    return { width: maxSide, height: maxSide }
  }
  const scale = Math.min(
    1,
    maxSide / dimensions.width,
    maxSide / dimensions.height
  )
  const minSide = Math.round(maxSide / 4)
  const fit = (side: number): number =>
    Math.max(Math.round(side * scale), Math.min(side, minSide))
  return { width: fit(dimensions.width), height: fit(dimensions.height) }
}
