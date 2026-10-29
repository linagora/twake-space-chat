import {
  EMOJI_SAMPLES,
  hasColour,
  isEmojiDrawable,
  newestDrawnVersion
} from '@/domain/emojiSupport'

const KEY = 'twake-chat.emoji-version'
const SIZE = 32

function draws(context: CanvasRenderingContext2D, emoji: string): boolean {
  context.clearRect(0, 0, SIZE, SIZE)
  context.fillText(emoji, 0, 0)
  return hasColour(context.getImageData(0, 0, SIZE, SIZE).data)
}

/**
 * The newest Emoji version the device draws, found once by drawing one sample
 * of each version on a canvas (a missing glyph is a grey box) and kept in the
 * storage for this browser. Infinity when it cannot tell: nothing is hidden.
 */
function detect(): number {
  // The last version of the samples is in the key: a new one is tested again
  const id = `${navigator.userAgent}|${String(EMOJI_SAMPLES.at(-1)?.[0])}`
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
      id: string
      max: number
    } | null
    if (kept?.id === id) return kept.max
  } catch {
    // Blocked storage: the test runs again
  }
  try {
    const context = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true })
    if (!context) return Infinity
    context.canvas.width = context.canvas.height = SIZE
    context.font = '24px sans-serif'
    context.textBaseline = 'top'
    const max = newestDrawnVersion(sample => draws(context, sample))
    try {
      localStorage.setItem(KEY, JSON.stringify({ id, max }))
    } catch {
      // Blocked storage: the test runs on the next load
    }
    return max
  } catch {
    return Infinity
  }
}

let newest: number | undefined

/** Whether this device draws the emoji (a missing glyph shows as a box). */
export function isDrawable(emoji: string): boolean {
  newest ??= detect()
  return isEmojiDrawable(emoji, newest)
}
