import { emoticonBefore } from './emoticons'
import { isInCodeBlock } from './isInCodeBlock'

/** An odd number of backticks before `at` on its line: an inline code is open. */
function isInInlineCode(text: string, at: number): boolean {
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at)
  return line.split('`').length % 2 === 0
}

/**
 * `text` with the emoticon that ends at `end` turned into its emoji, or null
 * when there is none or it sits in a fenced code block.
 */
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

/**
 * The change from `previous` to `next` (caret after it) when it inserts text
 * ending with a whitespace right after an emoticon: the text with its emoji,
 * and the caret after the whitespace. Null for anything else, a deletion
 * included. A paste is told apart by the caller (`isPaste`).
 *
 * Used by: Composer, on each change of a text field.
 */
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

/** The message sent, its last emoticon turned into its emoji. */
export function withTrailingEmoticon(message: string): string {
  return replaceEmoticonAt(message, message.length)?.text ?? message
}
