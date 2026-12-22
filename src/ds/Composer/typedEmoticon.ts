import { emoticonBefore } from './emoticons'
import { isInCodeBlock } from './isInCodeBlock'

function isInInlineCode(text: string, at: number): boolean {
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at)
  return line.split('`').length % 2 === 0
}

function replaceEmoticonAt(
  text: string,
  end: number
): { text: string; caret: number } | null {
  const found = emoticonBefore(text, end)
  if (
    !found ||
    isInCodeBlock(text, found.start) ||
    isInInlineCode(text, found.start)
  )
    return null
  return {
    text: text.slice(0, found.start) + found.emoji + text.slice(end),
    caret: found.start + found.emoji.length
  }
}

export function typedEmoticon(
  previous: string,
  next: string,
  caret: number,
  isPaste: boolean
): { text: string; caret: number } | null {
  const isInsertion =
    next.length > previous.length &&
    previous.endsWith(next.slice(caret)) &&
    /\s/.test(next[caret - 1] ?? '')
  if (isPaste || !isInsertion) return null
  const replaced = replaceEmoticonAt(next, caret - 1)
  return replaced && { text: replaced.text, caret: replaced.caret + 1 }
}

export function withTrailingEmoticon(message: string): string {
  return replaceEmoticonAt(message, message.length)?.text ?? message
}
