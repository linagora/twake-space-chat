import {
  isDrawn,
  isEmojiDrawable,
  newestDrawnVersion
} from '@/domain/emojiSupport'

const SIZE = 32
// An unassigned code point: the box (or nothing) a device draws for a glyph it lacks
const UNASSIGNED = '\u{10FFFD}'

/** What the test needs of a canvas context. */
export type Drawing = Pick<
  CanvasRenderingContext2D,
  'clearRect' | 'fillText' | 'getImageData' | 'font' | 'textBaseline'
>

/**
 * The newest Emoji version the device draws, found by drawing one sample of
 * each version on a canvas. Infinity when it cannot tell (no canvas, blank
 * or noisy readback): nothing is hidden.
 */
export function detectNewestEmojiVersion(context: Drawing | null): number {
  if (!context) return Infinity
  try {
    context.font = '24px sans-serif'
    context.textBaseline = 'top'
    const pixels = (text: string): Uint8ClampedArray => {
      context.clearRect(0, 0, SIZE, SIZE)
      context.fillText(text, 0, 0)
      return context.getImageData(0, 0, SIZE, SIZE).data
    }
    const blank = pixels(UNASSIGNED)
    return newestDrawnVersion(sample => isDrawn(pixels(sample), blank))
  } catch {
    return Infinity
  }
}

function canvasContext(): Drawing | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    return canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    return null
  }
}

let newest: number | undefined

/**
 * Whether this device draws the emoji (a missing glyph shows as a box). The
 * test runs at the first call: a picker opening, a « : » suggestion.
 */
export function isDrawable(emoji: string): boolean {
  newest ??= detectNewestEmojiVersion(canvasContext())
  return isEmojiDrawable(emoji, newest)
}
