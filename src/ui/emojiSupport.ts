import {
  isDrawn,
  isEmojiDrawable,
  newestDrawnVersion
} from '@/domain/emojiSupport'

const SIZE = 32
const UNASSIGNED = '\u{10FFFD}'

export type Drawing = Pick<
  CanvasRenderingContext2D,
  | 'clearRect'
  | 'fillText'
  | 'getImageData'
  | 'measureText'
  | 'font'
  | 'textBaseline'
>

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

export function drawsFlags(context: Drawing | null): boolean {
  if (!context) return true
  try {
    context.font = '24px sans-serif'
    const letter = context.measureText('\u{1F1EB}').width
    const flag = context.measureText('\u{1F1EB}\u{1F1F7}').width
    return !(letter > 0 && flag > 1.5 * letter)
  } catch {
    return true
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
let flags: boolean | undefined

export function isDrawable(emoji: string): boolean {
  newest ??= detectNewestEmojiVersion(canvasContext())
  flags ??= drawsFlags(canvasContext())
  return isEmojiDrawable(emoji, newest, flags)
}
